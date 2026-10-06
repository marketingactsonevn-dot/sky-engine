/**
 * THANH HEADER — 64px, tràn ngang, nền `surface`, KHÔNG bo góc, KHÔNG viền, KHÔNG bóng.
 *
 * Nó tách khỏi thân bằng BƯỚC TÔNG — trắng trên nền canvas có chấm — chứ không bằng một đường kẻ.
 * Một thanh ghim không bao giờ kẻ vạch.
 *
 * MỘT NÚT CHỮ DUY NHẤT TRÊN CẢ MÀN HÌNH: EXPORT, đứng SÁT MÉP PHẢI cùng icon lưu thiết lập xuất.
 * Mọi hành động còn lại là IconButton TRÒN — sáu nhãn chữ cạnh nhau thì không nhãn nào đọc được,
 * nên chỉ hành động không được phép đoán nhầm mới giữ chữ. Undo/redo là `ghost` (trần) vì chúng là
 * điều hướng lịch sử; các nút còn lại là `secondary` vì chúng mở ra thứ khác.
 *
 * ================================================================================================
 * CHIP PHIÊN BẢN LÀ MỘT ĐÈN BÁO SỐNG, KHÔNG PHẢI MỘT HẰNG SỐ IN RA
 * ================================================================================================
 * Nó đọc `GET /health` thật và mang bốn trạng thái:
 *
 *   checking     lần hỏi đầu chưa về — chip trung tính, KHÔNG phải màu lỗi. Gộp "đang hỏi" vào
 *                "hỏng" là báo engine chết trong giây đầu của mọi lần khởi động.
 *   ok           chip trung tính — số lấy từ engine (rút còn hai phần), không phải từ package.json.
 *   degraded     HTTP 200 nhưng `ok:false` — chip tint CẢNH BÁO + kèm `missing[]` NGUYÊN VĂN ngay
 *                cạnh nó. Danh sách đó là thứ duy nhất cho biết phải cài gì; giấu nó vào tooltip
 *                là bắt người dùng rê chuột lên một cái chip để biết vì sao app không chạy.
 *   unreachable  fetch ném lỗi — chip tint đỏ. KHÔNG hiện `missing[]`: lúc đó ta không biết gì
 *                cả, và đoán bừa là nói dối (§6.1).
 *
 * Nguồn là `store.healthState` — `startHealthWatch()` giữ đúng MỘT vòng hỏi cho cả app (2s khi chưa
 * ổn, thưa khi đã ổn, ngủ khi cửa sổ bị che). Header KHÔNG có vòng hỏi riêng.
 */
/* SỔ NEO «§»: «§N»/«§N.M» trơ trong file này trỏ vào bản mô tả màn hình cũ (không còn); sổ mục
   dịch neo ra chủ đề ở đầu `src/App.tsx`. */

import React from 'react';
import {
  AlertTriangle,
  Eraser,
  FolderOpen,
  History,
  ImagePlus,
  Redo2,
  RefreshCw,
  Save,
  ScanFace,
  SquareStop,
  Undo2,
} from 'lucide-react';
import { Logo } from './Logo';
/* Logo MiniMax (vector) cho segment của bộ chuyển workspace. Đây là import DUY NHẤT từ `src/minimax`
   vào vỏ app dùng chung, và nó chỉ là một hằng path: không kéo store, host hay service nào của
   MiniMax vào bundle của Retouch/Cut/Download. Xem chỗ dùng phía dưới và đầu `MiniMaxMark.tsx`. */
import { MiniMaxMark } from '../minimax/components/MiniMaxMark';
/* `mucCachNhin` chứ không `<HeaderViewControls>`: cụm Retouch đọc thẳng ba mục cách-nhìn để bản
   rộng và bản gom «…» dùng chung một định nghĩa. Ba workspace kia vẫn nhận `<HeaderViewControls>`
   từ `App.tsx` qua ổ `actions`. */
import { mucCachNhin } from './HeaderViewControls';
/* Khuôn co ngang — một hành động phụ là MỘT dữ liệu, vẽ được thành nút tròn trên thanh hoặc
   thành một dòng trong menu «…». Xem đầu `HeaderOverflow.tsx`. */
import { HeaderHepContext, HeaderOverflow, NutMuc, useHeaderHep, type MucHeader } from './HeaderOverflow';
import { Button, Chip, Divider, IconButton, SegmentedControl } from './ui';
import { cn } from './ui/cn';
import { ConfirmPopover, PopoverAnchor } from './ui/ConfirmPopover';
import { HistoryPanel } from './HistoryPanel';
import { StartPopover } from './StartPopover';
/* Dải báo «có bản mới» (SH-10 phần 3) — vẽ ở đây vì Header là thứ duy nhất CẢ BA workspace
   mount; xem ghi chú đầu `UpdateBanner.tsx`. */
import { UpdateBanner } from './UpdateBanner';
/* Chip «việc còn chạy nền» — ở đây vì Header là thứ duy nhất cả bốn workspace cùng mount. Xem đầu
   `ChipTienTrinhNen.tsx`. */
import { ChipTienTrinhNen, useSoViecNenHien } from './ChipTienTrinhNen';
/* Dải báo SỰ CỐ (mục 15) — đứng cạnh dải báo bản mới vì cùng loại tin «việc của vỏ app»
   và cùng cần có mặt ở CẢ BA workspace; xem đầu `SuCoBanner.tsx`. */
import { SuCoBanner } from './SuCoBanner';
import { ghiNhanSuCo } from '../lib/telemetryRunState';
import {
  EXPORT_STAGE_LABELS,
  exportTileStage,
  appBuildInfo,
  openPythonInstaller,
  restartEngine,
  serviceStatus,
  type EngineFailReason,
  isJobTerminal,
  type Health,
} from '../lib/api';
/* Chỉ để ĐỌC SỐ cạnh dài của khổ xuất đang chọn — cùng bảng `EXPORT_LONG_EDGE` mà hộp thoại
   Xuất và cả hai đường gửi job dùng. Chép «2560» thành chữ ở đây là một chỗ nữa để lệch. */
import { EXPORT_LONG_EDGE, type ExportSizeId } from '../lib/designRender';
import { useI18n } from '../lib/i18n';
import { dangNgan, phienBanHienThi } from '../lib/phienBan';
import { engineFailCopy } from '../lib/engineFailCopy';
import { mod } from '../lib/platform';
import { getDialogExportSnapshot, subscribeDialogExport } from '../lib/exportRunState';
import { useShortcuts } from '../hooks/useShortcuts';
import { useStore } from '../store/useStore';

export type Workspace = 'cut' | 'retouch' | 'download' | 'minimax';
export type HealthState = 'checking' | 'ok' | 'degraded' | 'unreachable';
export type Theme = 'light' | 'dark';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   KHUÔN CO NGANG CỦA THANH HEADER
   ══════════════════════════════════════════════════════════════════════════════════════════
   Header Retouch ở bố cục rộng cần ~1230 px (tiếng Việt là ca xấu nhất); dưới đó cụm hành động
   `shrink-0` tràn qua mép phải và nút XUẤT nằm ngoài cửa sổ — không có thanh cuộn nào để với tới.

   LUẬT NHƯỜNG CHỖ, theo đúng thứ tự ai chịu thiệt trước:

     1. wordmark cạnh logo cắt bằng ellipsis rồi biến mất  (logo + chip KHÔNG BAO GIỜ co)
     2. nhãn buổi chụp cắt bằng ellipsis
     3. HẸP: cụm phụ gom vào một nút «…», nút Album bỏ chữ còn icon, khoảng cách giữa các cụm
        siết 16 → 8
     4. KHÔNG BAO GIỜ nhường: bộ chuyển workspace và nút hành động chính (XUẤT / TẢI TẤT CẢ /
        BẮT ĐẦU RENDER). Hai thứ này giữ `shrink-0` và không có đường nào gom chúng đi.

   HẸP = bề rộng dưới SÀN `NGUONG_HEADER_HEP` (1360 — bố cục gom cần ~1130 px nên mọi ca «rộng không
   vừa» đều vừa khi gom) *HOẶC* bố cục rộng vừa vẽ ra ĐO ĐƯỢC là tràn (`doThieuChoThanh`: một phần
   tử chòi khỏi hộp ô flex chứa nó). Vế hai cần vì nhu cầu của bố cục rộng là DỮ LIỆU (engine chết
   thêm nút chữ, `missing[]`, ngôn ngữ, chip của Cut) — thanh có thể KHÔNG tràn (`scrollWidth ===
   clientWidth`) mà ruột ô flex bị bóp dưới min-content và đè sang ô bên cạnh.

   ⚠ Số pixel đo bằng TRÌNH DUYỆT THẬT: jsdom không chạy layout (§I-bis mục 16 của
   `docs/BAY-FAST-CUT.md`). Gate `check:header:hep` ghim CƠ CHẾ (ngưỡng, danh sách mục gom, hai
   thứ không được gom) chứ không ghim pixel.
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/**
 * SÀN bề ngang (px) của `<header>`: DƯỚI nó cụm phụ LUÔN gom vào «…». Trên nó vẫn gom khi bố cục
 * rộng đo được là tràn (xem khối trên). Đổi con số là gate đỏ — phải đo lại.
 */
export const NGUONG_HEADER_HEP = 1360;

/**
 * «Thanh header đang hẹp» — đọc được từ BẤT KỲ node nào được vẽ TRONG header, kể cả node do
 * `App.tsx` dựng rồi cắm qua ổ `buoiSlot` (context, không xâu prop qua bốn tầng). Context + hook
 * sống ở `HeaderOverflow.tsx` (`HeaderViewControls` cũng đọc); re-export để `App.tsx`/
 * `BuoiChupBar.tsx` giữ đường import.
 */
export { useHeaderHep };

/**
 * Đo bề ngang THẬT của thanh bằng `ResizeObserver`, không bằng `window.innerWidth`:
 *   · toàn app đặt `zoom: var(--ui-zoom)` lên `:root` — dưới `zoom` thì `innerWidth` và số đo CSS
 *     của thanh là hai đơn vị khác nhau; `ResizeObserver` trả đúng đơn vị bố cục đang viết bằng;
 *   · thanh có thể không rộng bằng cửa sổ; đo chính nó thì không phải nhớ điều đó.
 *
 * `borderBoxSize` chứ không `contentRect` (hộp nội dung đã trừ 48px padding `px-6`, so với ngưỡng
 * viết theo bề ngang thanh là lệch 48px). `contentRect` chỉ là đường lui.
 *
 * VẾ HAI — BỐ CỤC RỘNG ĐO ĐƯỢC LÀ TRÀN: `hep = rong < NGUONG_HEADER_HEP || rong < nguongTran`, với
 * `nguongTran` là bề rộng thanh mà DƯỚI nó bố cục rộng ĐÃ ĐO là tràn (0 = chưa thấy). Sau MỖI lượt
 * commit ở bố cục rộng, và trong callback `ResizeObserver` (chạy SAU layout), hỏi `doThieuChoThanh`;
 * thiếu `d` px thì ghi `nguongTran = rong + d` và gom.
 *
 * PHẢI NHỚ `nguongTran` thay vì hỏi «đang tràn không» mỗi lượt: bố cục GOM không tràn, nên hỏi trên
 * bố cục gom là bung ra rộng rồi lại tràn rồi lại gom — dao động vô hạn. Chỉ thử lại bố cục rộng khi
 * cửa sổ đã rộng tới ngưỡng (hội tụ sau vài bước, mỗi bước một lượt render đồng bộ TRƯỚC lượt sơn).
 * `khoa` (chuỗi gom những thứ đổi nội dung thanh: trạng thái engine, ngôn ngữ, lý do hỏng,
 * `missing[]`…) đổi là quên ngưỡng và thử rộng lại.
 *
 * Ba con số (`rong`, `nguongTran`, `hep`) sống trong ref, KHÔNG trong state: chỉ CỜ `hep` mới đáng
 * một lượt render. jsdom: `ResizeObserver` câm và rect toàn 0 → `hep` ở lại `false`, gate cũ y
 * nguyên; gate mới lái vế hai bằng một bản đồ hộp giả (xem `check-header-hep.ts` nhóm 7).
 */
function useHeaderHepDo(ref: React.RefObject<HTMLElement | null>, khoa: string): boolean {
  const [hep, setHep] = React.useState(false);
  /** Bề rộng thanh, px CSS. 0 = chưa có bố cục (jsdom — nó không chạy layout, §I-bis mục 16). */
  const rongRef = React.useRef(0);
  /** Bề rộng mà DƯỚI nó bố cục rộng đã đo là tràn; 0 = chưa thấy tràn với nội dung hiện tại. */
  const nguongTranRef = React.useRef(0);
  const hepRef = React.useRef(false);
  hepRef.current = hep;

  /** Bố cục RỘNG đang vẽ mà tràn → nhớ bề rộng cần có. Ở bố cục gom không có gì để đo. */
  const doTran = React.useCallback(() => {
    const el = ref.current;
    if (!el || hepRef.current || rongRef.current <= 0) return;
    const thieu = doThieuChoThanh(el);
    if (thieu > 0) {
      nguongTranRef.current = Math.max(nguongTranRef.current, rongRef.current + thieu);
    }
  }, [ref]);

  /** Quyết định lại cờ từ hai con số. Đoán bừa khi chưa có bố cục là bật gom trên cửa sổ 4K. */
  const xet = React.useCallback(() => {
    const rong = rongRef.current;
    if (rong <= 0) return;
    setHep(rong < NGUONG_HEADER_HEP || rong < nguongTranRef.current);
  }, []);

  /* `useLayoutEffect` VÀ MỘT PHÉP ĐO ĐỒNG BỘ, không chỉ trông vào lượt gọi đầu của `ResizeObserver`:
     chạy TRƯỚC lượt sơn đầu tiên, nên người dùng không thấy một nhịp bố cục RỘNG (bố cục có bug) ở cửa
     sổ hẹp. `offsetWidth` chứ không `getBoundingClientRect().width`: dưới `zoom` của workspace Cut, rect
     trả pixel màn hình còn `offsetWidth` trả pixel CSS — đúng đơn vị `NGUONG_HEADER_HEP` viết bằng. */
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.offsetWidth > 0) {
      rongRef.current = el.offsetWidth;
      doTran();
      xet();
    }

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const e = entries[0];
      if (!e) return;
      /* `borderBoxSize` chứ không `contentRect`: `contentRect` là hộp NỘI DUNG (đã trừ 48px
         `px-6`), so nó với một ngưỡng viết theo bề ngang thanh là lệch đúng 48px. */
      const rong = e.borderBoxSize?.[0]?.inlineSize ?? e.contentRect?.width ?? 0;
      if (rong <= 0) return;
      rongRef.current = rong;
      doTran();
      xet();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, doTran, xet]);

  /* Nội dung thanh đổi → ngưỡng tràn cũ đo trên nội dung cũ, bỏ; `xet()` có thể mở lại bố cục
     rộng và effect «sau mỗi commit» dưới đây đo lại nó ngay trong lượt kế. */
  const khoaTruoc = React.useRef(khoa);
  React.useLayoutEffect(() => {
    if (khoaTruoc.current === khoa) return;
    khoaTruoc.current = khoa;
    nguongTranRef.current = 0;
    xet();
  }, [khoa, xet]);

  /* Sau MỖI lượt commit (cố ý không có mảng phụ thuộc): chip đỏ hiện ra, nhãn nút đổi thành
     «Đang khởi động lại…», một chip mới ở ổ `status` — mỗi thứ là một commit, và bố cục rộng
     vừa vẽ có tràn không thì chỉ hỏi được SAU khi nó đã nằm trong DOM. */
  React.useLayoutEffect(() => {
    doTran();
    xet();
  });

  return hep;
}

/**
 * Bố cục ĐANG VẼ của thanh còn thiếu bao nhiêu px CSS để không phần tử nào chòi khỏi hộp cha
 * của nó — 0 nghĩa là vừa.
 *
 * Hai kiểu tràn, cùng một phép đo:
 *   · một Ô FLEX (con trực tiếp của thanh) chòi khỏi hộp nội dung của thanh — bug B-4 cũ, nút
 *     XUẤT ra ngoài cửa sổ;
 *   · RUỘT của một ô chòi khỏi ô — ô `min-w-0` bị bóp dưới min-content (nút chữ không co được),
 *     phần thừa đè lên ô bên cạnh. Đây là ca engine offline ở 1360…1530: thanh KHÔNG tràn,
 *     `scrollWidth` của thanh câm, chỉ hộp của từng nút mới nói.
 *
 * KHÔNG dùng `scrollWidth` của ô: popover của `PopoverAnchor` neo `absolute left-0 … w-64` ngay
 * trong ô Buổi chụp, mở ra là `scrollWidth` của ô nhảy thêm 256 px — một popover mở mà kéo cả
 * thanh vào chế độ gom là bug mới. Nên duyệt hộp thật và BỎ QUA mọi thứ `absolute`/`fixed`
 * (popover, tooltip, h1 `sr-only`): chúng không chiếm chỗ trong dòng chảy. Cũng không đi xuống
 * dưới một hộp tự cắt (`truncate`, `overflow-hidden`): phần thừa của nó đã bị nuốt, không đè ai.
 *
 * Dưới `zoom` (workspace Cut) rect là px MÀN HÌNH còn `offsetWidth` là px CSS — quy về CSS bằng
 * đúng tỉ lệ của chính thanh, để cộng được với `rong`. Dưới 1 px coi là 0: sai số làm tròn của
 * subpixel không phải một cái nút đè lên cái nút khác.
 */
function doThieuChoThanh(thanh: HTMLElement): number {
  const hopThanh = thanh.getBoundingClientRect();
  if (hopThanh.width <= 0) return 0;
  const tiLe = thanh.offsetWidth > 0 ? hopThanh.width / thanh.offsetWidth : 1;
  const demPhai = (parseFloat(getComputedStyle(thanh).paddingRight) || 0) * tiLe;
  const mepThanh = hopThanh.right - demPhai;
  const ngoaiDongChay = (cs: CSSStyleDeclaration) => cs.position === 'absolute' || cs.position === 'fixed';
  const tuCat = (cs: CSSStyleDeclaration) =>
    cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.overflowX === 'auto' || cs.overflowX === 'scroll';
  let thieu = 0;
  const duyet = (cha: Element, mep: number): void => {
    for (const con of Array.from(cha.children)) {
      const cs = getComputedStyle(con);
      if (ngoaiDongChay(cs)) continue;
      const hop = con.getBoundingClientRect();
      if (hop.width > 0) thieu = Math.max(thieu, hop.right - mep);
      if (!tuCat(cs)) duyet(con, mep);
    }
  };
  for (const o of Array.from(thanh.children)) {
    const cs = getComputedStyle(o);
    if (ngoaiDongChay(cs)) continue;
    const hop = o.getBoundingClientRect();
    if (hop.width <= 0) continue;
    thieu = Math.max(thieu, hop.right - mepThanh);
    if (!tuCat(cs)) duyet(o, hop.right);
  }
  thieu /= tiLe;
  return thieu < 1 ? 0 : Math.ceil(thieu);
}

export interface HeaderProps {
  workspace?: Workspace;
  onWorkspaceChange?: (workspace: Workspace) => void;

  /* ── BA Ổ CẮM CHO CÁC WORKSPACE KHÁC ─────────────────────────────────────────────────────────
   * Thanh này là CỦA CHUNG: logo, bộ chuyển workspace, và ba nút cách-nhìn (Control Center · ngôn ngữ
   * · sáng/tối, xem `HeaderViewControls`) đứng y một chỗ dù đang ở đâu. Ba thứ đổi theo workspace thì
   * `App.tsx` — chỗ NỐI — truyền vào:
   *
   *   `wordmark`  chữ cạnh logo. Mặc định RETOUCH::ENGINE; mỗi workspace giữ tên riêng (bốn nhãn
   *               workspace cố ý không dịch trong `i18n.ts`).
   *   `status`    khối chip cạnh wordmark. Không truyền → chip sức khoẻ engine Python. Cut truyền chip
   *               của nó (`CutBrandStatus`) — engine Python không liên quan gì đến việc cắt video.
   *   `actions`   cụm nút bên phải. Không truyền → cụm Retouch nguyên bản dưới đây. Cut truyền
   *               `CutHeaderActions` (Undo/Redo · ba nút cách-nhìn · thư mục xuất · xoá dự án ·
   *               STOP · START_RENDER).
   *
   * Không truyền cả ba = header Retouch (Control Center · lưới mặt · VI/EN · sáng/tối qua
   * `mucCachNhin`, lưới mặt cắm sau Control Center). */
  wordmark?: string;
  status?: React.ReactNode;
  actions?: React.ReactNode;

  /**
   * Ổ CẮM THỨ TƯ — dải «buổi chụp» của Retouch (mục 7, phiên 2).
   *
   * Đứng RIÊNG chứ không nhét vào `status`: `status` là chỗ nói về SỨC KHOẺ engine, và Cut/Download
   * đã chiếm nó bằng chip của riêng chúng. Buổi chụp là một khái niệm của Retouch, nên hai
   * workspace kia không truyền gì và thanh header của chúng không đổi một pixel.
   *
   * Vẽ NGAY SAU khối thương hiệu, TRƯỚC khoảng co giãn đầu tiên: toggle workspace phải ở đúng
   * giữa THANH (xem ghi chú «Hai khoảng co giãn hai bên»), nên mọi thứ thêm vào phải nằm trong
   * một trong hai cụm mép, không được chen vào giữa hai khoảng đó.
   */
  buoiSlot?: React.ReactNode;

  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;

  /** Số ảnh sẽ vào lô export — `selectedIds`, hoặc mọi ảnh `dirty` (§5.1). 0 thì nút tắt. */
  exportCount?: number;

  /**
   * Bốn hành động, bốn nút, KHÔNG trùng nhau — thứ tự đọc là vào → ra, hai nút "ra" đứng cạnh nhau
   * ở mép phải:
   *
   *   `onOpenPhotos`        icon thư mục  → chọn THƯ MỤC, nạp mọi ảnh trong đó   (đầu cụm 2)
   *   `onAddPhotos`         icon ảnh+     → chọn TỪNG FILE ảnh để thêm vào (tooltip nút thư mục phải
   *                                         nói rõ nó mở THƯ MỤC)
   *   `onOpenExportDialog`  icon lưu      → mở hộp thoại export (chọn định dạng, thư mục, hậu tố)
   *   `onExport`            nút EXPORT    → xuất NGAY bằng thiết lập đang có, không hỏi gì
   */
  onOpenPhotos?: () => void;
  onAddPhotos?: () => void;
  /** Mở hộp New Document — cùng đường với «Blank Canvas» của màn khởi động. */
  onStartBlank?: () => void;
  /** Mở hộp tạo Collage — dây truyền xuyên xuống mục «Collage» của StartPopover. */
  onCollage?: () => void;
  onOpenExportDialog?: () => void;
  onExport?: () => void;
  onOpenControlCenter?: () => void;

  theme?: Theme;
  onToggleTheme?: () => void;
  /** Lưới khuôn mặt đang bật hay tắt. */
  faceOverlay?: boolean;
  onToggleFaceOverlay?: () => void;

  onClearAll?: () => void;

  /**
   * Sức khoẻ engine từ store. Truyền `healthState` là header dừng vòng hỏi của chính nó — đó là
   * cái công tắc, không phải `health`, vì `health` hợp lệ khi bằng `null` (chưa hỏi xong).
   */
  health?: Health | null;
  healthState?: HealthState;
  /** Bấm vào chip khi engine chưa ổn — mở màn chẩn đoán §6.1. Không truyền thì chip là chữ chết. */
  onShowHealth?: () => void;
}

/* ================================================================================================
 * PHÍM TẮT TRONG TOOLTIP — §7. `MOD` là ⌘ trên macOS, Ctrl ở nơi khác.
 *
 * Đọc `userAgent` chứ không `navigator.platform`: `platform` đã bị bỏ (deprecated) và trong
 * webview Tauri trên macOS nó có thể trả chuỗi rỗng, lúc đó cả app hiện "Ctrl" trên máy Mac.
 * ============================================================================================== */
// IS_MAC + mod() ở `lib/platform.ts` — Cut/ShortcutsOverlay cùng đọc một bản.

/* KHÔNG có vòng hỏi /health riêng trong Header: `store.healthState` (`startHealthWatch()`) là vòng
   DUY NHẤT của app. Một `setInterval` thứ hai ở đây là hai vòng hỏi engine lệch nhịp nhau. */

export function Header({
  workspace = 'retouch',
  onWorkspaceChange,
  wordmark = 'RETOUCH::ENGINE',
  status,
  actions,
  buoiSlot,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  exportCount = 0,
  onExport,
  onOpenPhotos,
  onAddPhotos,
  onStartBlank,
  onCollage,
  onOpenExportDialog,
  onOpenControlCenter,
  theme = 'light',
  onToggleTheme,
  faceOverlay = false,
  onToggleFaceOverlay,
  onClearAll,
  health: healthProp,
  healthState,
  onShowHealth,
}: HeaderProps) {
  /* The header language switch lives in `HeaderViewControls` with the light/dark button and
     Control Center — three view buttons shared by the workspaces. Only `t` is needed here. */
  const { t, lang, toggle: toggleLang } = useI18n();

  /* ── KHUÔN CO NGANG ─────────────────────────────────────────────────────────────────────────
     Thanh tự đo mình; `hep` chảy xuống cả cây header qua context, kể cả tới node mà `App.tsx` cắm
     vào ổ `buoiSlot`. Lời gọi hook nằm DƯỚI, sau khi biết trạng thái engine: nó cần `khoa` nội dung. */
  const thanhRef = React.useRef<HTMLElement | null>(null);

  /* ── BẢNG LỊCH SỬ (I6) + PHÍM TẮT (I7) ĐẶT Ở ĐÂY ────────────────────────────────────────────
   * Header là component luôn mounted đúng một bản trong cả phiên (Shell render nó ở slot `header`),
   * và bảy hành động mà phím tắt cần — hoàn tác, làm lại, mở ảnh, xuất, hộp thoại xuất, Control
   * Center, xoá hết — ĐÃ là props của Header. Không phải kéo thêm dây nào.
   *
   * `useShortcuts` cố ý KHÔNG đăng ký selector nào của store (nó đọc bằng `getState()` trong
   * chính lúc bấm phím), nên nó không thêm một lượt render nào cho Header. */
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const toggleHistory = React.useCallback(() => setHistoryOpen((v) => !v), []);
  const closeHistory = React.useCallback(() => setHistoryOpen(false), []);

  /* ── XOÁ HẾT PHẢI HỎI LẠI ────────────────────────────────────────────────────────────────────
   * «Xoá mọi chỉnh sửa» là hành động phá huỷ duy nhất trên thanh này: nút (VÀ CẢ PHÍM TẮT ⇧R — đi
   * vòng qua hộp hỏi là cửa sau vô nghĩa) chỉ MỞ một ConfirmPopover; `onClearAll` thật chỉ chạy khi
   * bấm nút đỏ trong hộp. Tiêu điểm mặc định ở Huỷ — luật của `ConfirmPopover`. */
  const [clearAsk, setClearAsk] = React.useState(false);
  const requestClearAll = React.useCallback(() => {
    if (onClearAll) setClearAsk(true);
  }, [onClearAll]);
  const closeClearAsk = React.useCallback(() => setClearAsk(false), []);

  useShortcuts({
    onUndo,
    onRedo,
    onOpenPhotos,
    onExport,
    onOpenExportDialog,
    onOpenControlCenter,
    onClearAll: requestClearAll,
    onToggleHistory: toggleHistory,
    /* ⌘1…⌘4 đi qua ĐÚNG cửa mà thanh chuyển đang dùng — xem docstring `onDoiWorkspace`. */
    onDoiWorkspace: onWorkspaceChange,
  });

  /* Bấm RA NGOÀI thì đóng bảng. Nghe ở giai đoạn CAPTURE trên `pointerdown`: một cú bấm vào
     thanh trượt trong panel sẽ `stopPropagation` ở pha bubble (chúng làm thế để pan không cướp
     cú kéo), nên nghe ở pha bubble là bảng lịch sử kẹt mở mãi sau khi người dùng đã quay lại
     làm việc khác. */
  const historyRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!historyOpen) return;
    const onDown = (event: PointerEvent) => {
      const node = historyRef.current;
      if (node && event.target instanceof Node && !node.contains(event.target)) {
        setHistoryOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [historyOpen]);

  /* ── LÔ XUẤT NHANH HỎNG THÌ PHẢI THẤY ĐƯỢC ─────────────────────────────────────────────────
   *
   * Nút EXPORT xuất NGAY, không mở hộp thoại. Khi `startExport` dừng giữa chừng (engine chưa có route
   * design, khuôn tên file engine đặt không nổi…) nó ghi lý do vào `store.job.error` — và chỗ DUY
   * NHẤT vẽ trường đó ra là ở đây.
   *
   * Hai selector TRẢ VỀ GIÁ TRỊ NGUYÊN THUỶ, không trả object: một selector trả `s.job` sẽ dựng
   * lại tham chiếu theo mỗi khung tiến độ và kéo cả header render theo. Ở đây header chỉ vẽ lại
   * khi trạng thái job đổi. */
  const jobState = useStore((s) => s.job?.state ?? null);
  /* Nút «Khởi động lại engine» trên cụm chip đỏ. Sau khi lệnh xong KHÔNG tự đổi chip: vòng hỏi
     /health ở nhịp 2s của trạng thái hỏng sẽ tự thấy engine dậy — một nguồn sự thật. */
  const [restarting, setRestarting] = React.useState(false);
  const jobError = useStore((s) => s.job?.error ?? null);
  const pushToast = useStore((s) => s.pushToast);

  /* ── VÌ SAO ENGINE KHÔNG DẬY ──────────────────────────────────────────────────────────────
   * `/health` ném lỗi chỉ nói «không gọi được»; LÝ DO (chưa cài Python 3.12, thoát mã 86…) nằm
   * ở slot của Rust. Hai nguồn: hỏi `service_status` mỗi khi chip chuyển đỏ, và nghe
   * `service-failed` để có câu trả lời ngay lúc Rust biết — không đợi vòng /health 2 s.
   * Nghe thêm `service-restarted`: engine chết sau READY và Rust vừa spawn lại — một toast nói
   * thật, vì ảnh đang xem sẽ dựng lại khung mới. */
  const [failReason, setFailReason] = React.useState<EngineFailReason | null>(null);
  React.useEffect(() => {
    if (!('__TAURI_INTERNALS__' in window)) return;
    let live = true;
    const unlisten: Array<() => void> = [];
    void import('@tauri-apps/api/event').then(({ listen }) => {
      void listen<EngineFailReason>('service-failed', (e) => {
        if (live) setFailReason(e.payload ?? null);
      }).then((u) => unlisten.push(u));
      void listen<number | null>('service-restarted', (e) => {
        if (!live) return;
        setFailReason(null);
        pushToast('warn', t('The engine crashed (code {code}) and was restarted — the photo on stage is being rebuilt.', {
          code: e.payload ?? '—',
        }));
        /* ĐÂY LÀ «engine chết SAU READY». Ca «engine không dậy nổi lúc mở app» đi đường khác
           (`service-failed` + `engineFailCopy`) và KHÔNG phải sự cố cần báo cáo: người dùng chưa
           mất việc gì và app đã có câu + nút chỉ đúng chỗ. */
        ghiNhanSuCo('engine-chet', { maThoat: e.payload ?? '—', daTungReady: true });
      }).then((u) => unlisten.push(u));
    }).catch((e) => {
      /* CHUNK HỎNG PHẢI NÓI RA (cùng lớp với `designSessionPersist` ở `useStore`): nạp hỏng ở đây là
         chip engine MẤT hai nguồn tin nhanh nhất (`service-failed`, `service-restarted`) im lặng.
         Vào sổ sự cố chứ không toast: `@tauri-apps/api/event` hỏng nghĩa là cả gói API Tauri hỏng —
         một toast về «sự kiện engine» chỉ che mất câu lỗi thật. */
      ghiNhanSuCo('ngoai-le-front', { loi: e instanceof Error ? e.message : String(e), nguon: 'import(@tauri-apps/api/event)' });
    });
    return () => {
      live = false;
      for (const u of unlisten) u();
    };
  }, [pushToast, t]);

  /* ── DẤU BUILD CỦA VỎ APP (SH-10) — một lần, vào tooltip chip. ────────────────────────── */
  const [build, setBuild] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    void appBuildInfo().then((b) => {
      if (live && b) setBuild(b.build);
    });
    return () => {
      live = false;
    };
  }, []);
  const dismissJob = useStore((s) => s.dismissJob);

  /* ── TIẾN ĐỘ THẬT CỦA LÔ ⌘E ──────────────────────────────────────────────────────────────────
   * Phần trăm = (done + skipped + frac ảnh đang chạy)/total — cùng công thức với thanh trong
   * hộp thoại Xuất, và `frac` là khung SSE `tick` thật của engine chứ không phải một easing.
   * Selector trả SỐ NGUYÊN đã làm tròn (luật giá-trị-nguyên-thuỷ ở trên): tick về ~4 lần/giây
   * nhưng header chỉ vẽ lại khi con số PHẦN TRĂM đổi. Kẹp 99 khi chưa terminal — «100%» mà
   * job chưa `done` là một lời hứa sai đúng một giây. */
  /* Lô của HỘP THOẠI Xuất sau khi bấm «Hide» — nguồn thứ hai của badge %, qua external store của
     exportRunState (job đó sống trong state cục bộ của ExportDialog, không phải trong s.job).
     Selector trả SỐ NGUYÊN như jobPct — cùng luật render. */
  const dialogPct = React.useSyncExternalStore(subscribeDialogExport, () => {
    const p = getDialogExportSnapshot();
    return p && p.total > 0 ? Math.min(99, Math.floor(((p.done + p.frac) / p.total) * 100)) : null;
  });
  const jobPct = useStore((s) =>
    s.job && !isJobTerminal(s.job.state) && s.job.total > 0
      ? Math.min(
          99,
          Math.floor(
            ((s.job.done + (s.job.skipped?.length ?? 0) + (s.job.frac ?? 0)) / s.job.total) * 100,
          ),
        )
      : null,
  );
  const jobStage = useStore((s) => s.job?.stage ?? null);
  /* ── NÚT DỪNG CỦA LÔ ⌘E ─────────────────────────────────────────────────────────────────────
   * Đường DUY NHẤT gọi `useStore.cancelExport` — không có nó thì lô ⌘E chạy tới hết hoặc tắt app.
   *
   * Hai selector nguyên thuỷ: «có lô đang chạy không» và «đã bấm Dừng chưa». KHÔNG dùng
   * `jobPct !== null` làm cửa hiện nút: `jobPct` còn đòi `total > 0`, mà một lô đang ở khoảnh
   * dựng lớp design thì tiến độ chưa có nghĩa — đúng khoảnh cần nút nhất.
   * Nút này KHÔNG phục vụ lô của hộp thoại Xuất (`dialogPct`): job đó có nút Huỷ của chính nó;
   * bắn `cancelExport` vào đấy là bấm vào một job khác. */
  const jobLive = useStore((s) => s.job !== null && !isJobTerminal(s.job.state));
  const jobCancelling = useStore((s) => s.job?.cancelling === true);
  const cancelExport = useStore((s) => s.cancelExport);

  /* ── RƠI VỀ TẤM ĐANG MỞ ─────────────────────────────────────────────────────────────────────
   * `exportCount` từ App có thể là 0 khi một canvas SẠCH đang mở. Cùng luật rơi với `startExport`
   * (lô rỗng thì tự lấy `photoId` đang mở): nút hiện 1 và bấm được, tooltip nói rõ nó xuất TẤM
   * ĐANG MỞ. Selector trả boolean nguyên thuỷ. */
  const hasOpenDoc = useStore((s) => s.photoId !== null);
  const effectiveCount = exportCount > 0 ? exportCount : hasOpenDoc ? 1 : 0;

  /* ── ĐÍCH XUẤT TRONG TOOLTIP — «2560 px → Desktop» ───────────────────────────────────────────
   * Nút xuất-ngay phải nói nó ghi VÀO ĐÂU (`outputDir null` = ~/Desktop). Chỉ lấy BASENAME thư mục —
   * đủ để nhận ra «à, thư mục giao khách». Selector trả chuỗi nguyên thuỷ. */
  const exportDest = useStore((s) => {
    const dir = s.outputDir;
    if (!dir) return 'Desktop';
    const parts = dir.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] ?? dir;
  });

  /* ── KHỔ XUẤT PHẢI CÓ MẶT TRONG TOOLTIP NÚT EXPORT ─────────────────────────────────────────
   * Nút xuất NGAY và mặc định khổ 2560 px — người chưa từng mở hộp Xuất sẽ nhận ảnh thu nhỏ mà
   * không chữ nào báo trước. Tooltip đọc từ chính `exportSettings.size` mà `startExport` dùng.
   * Selector trả chuỗi nguyên thuỷ. Ép kiểu tại chỗ đọc vì bản `ExportSettings` trong `lib/types.ts`
   * chưa khai `size` (hai định nghĩa chưa gộp — xem `useStore.startExport`). */
  const exportSizeId = useStore(
    (s) => (s.exportSettings as { size?: ExportSizeId }).size ?? 'medium',
  );
  // KHÔNG `?? 2560` sau phép tra: `null` ở đây là một GIÁ TRỊ («Chất lượng gốc»), không phải
  // thiếu dữ liệu — vá nullish là khổ gốc hiện thành «2560 px», đúng cái lời hứa sai đang chữa.
  const exportLongEdge = EXPORT_LONG_EDGE[exportSizeId];
  // Khổ có đích nói bằng SỐ («2560 px» không cần dịch); khổ gốc nói bằng đúng nhãn của ô
  // «Khổ ảnh» trong hộp thoại — hai chỗ một chữ, người dùng khớp được ngay.
  const exportSizeLabel = exportLongEdge !== null ? `${exportLongEdge} px` : t('Full quality');

  /* SỨC KHOẺ ENGINE PYTHON — LẤY TỪ ĐÂU.
     Đường CHÍNH là prop: `<App>` truyền `health`/`healthState` xuống (Retouch), ba workspace kia
     truyền `status`. Hai dòng dưới chỉ là LƯỚI AN TOÀN cho một chỗ dựng tương lai quên prop — ĐỌC
     store, nguồn sự thật duy nhất, không dựng vòng hỏi thứ hai.

     Selector TỰ TẮT khi prop có mặt: nó trả một hằng (`null`/`undefined`), nên zustand không đánh
     thức header của Cut/Download/MiniMax vì tin về engine Python. Rẻ hơn một `if` quanh hook — thứ
     React cấm. §I-9 (engine hỏng ≠ engine không gọi được) vẫn phân biệt y nguyên. */
  const healthStore = useStore((s) =>
    healthProp === undefined && healthState === undefined ? s.health : null,
  );
  const healthStateStore = useStore((s) => (healthState === undefined ? s.healthState : undefined));
  const engine = healthProp ?? healthStore;
  const state = healthState ?? healthStateStore ?? 'checking';

  /* Chip vừa chuyển đỏ → hỏi lý do (ảnh chụp, không chờ). Xanh lại → xoá lý do cũ. */
  React.useEffect(() => {
    if (state !== 'unreachable') {
      setFailReason(null);
      return;
    }
    let live = true;
    void serviceStatus().then((st) => {
      if (live && st?.state === 'failed') setFailReason(st.reason);
    });
    return () => {
      live = false;
    };
  }, [state]);
  const failCopy = engineFailCopy(failReason);
  /* Chip đỏ = engine ĐÃ chết; cờ «đang xuất» phía Rust (nếu còn) chỉ là cờ kẹt → `force`. */
  const doRestart = React.useCallback(() => {
    if (restarting) return;
    setRestarting(true);
    void restartEngine({ force: true }).finally(() => setRestarting(false));
  }, [restarting]);
  const doOpenInstaller = React.useCallback(() => {
    void openPythonInstaller().catch((error) => {
      pushToast('error', error instanceof Error ? error.message : String(error));
    });
  }, [pushToast]);

  // Nguồn chung với Fast Cut + Download (`lib/phienBan.ts`); engine trả lời thì ưu tiên số THẬT
  // của engine đang chạy — hai số chỉ lệch khi máy dev chạy engine của bản khác dưới chân app.
  const version = phienBanHienThi(engine?.version);
  /* Chip in NGẮN hai phần đầu của số phiên bản — cùng khuôn với chip Fast Cut (`APP_VERSION_SHORT`); số đầy đủ
     ba phần vẫn nằm trong tooltip (`chipTitle`) để đối chiếu engine. */
  const versionShort = dangNgan(version).slice(1);
  const missing = engine?.missing ?? [];

  /* ── KHUÔN CO NGANG, LỜI GỌI THẬT ──────────────────────────────────────────────────────────
     `khoa` gom những thứ đổi NỘI DUNG của thanh ở bố cục rộng: trạng thái engine (chip đỏ + nút chữ),
     ngôn ngữ, lý do hỏng (một hay hai nút), «đang khởi động lại…», `missing[]`, wordmark, workspace
     (ổ `status`/`actions` đổi cả cụm). Khoá đổi = ngưỡng tràn cũ vô nghĩa, thử lại bố cục rộng.
     Nội dung ổ LỚN LÊN thì vẫn bắt được (đo sau mỗi commit); NHỎ ĐI mà khoá không đổi thì thanh gom
     tới lần kéo cửa sổ kế — chấp nhận. */
  /* SỐ CHIP VIỆC NỀN đang vẽ (HM-AI-02) vào khoá: chip của `ChipTienTrinhNen` là state
     RIÊNG của nó — header không render lại khi một việc hiện ra, nên phép «đo sau mỗi commit»
     không thấy chip thứ hai làm tràn thanh. Đếm (kẹp 3) là số nguyên thuỷ: phần trăm chạy thì
     header KHÔNG vẽ lại, chỉ lúc một việc mọc ra/biến mất (`check:shell:chipnen` đếm lượt vẽ).
     Cùng hàm lọc với chip. */
  const soViecNen = useSoViecNenHien(workspace);
  const khoaNoiDung = [
    workspace,
    state,
    lang,
    failReason?.kind ?? '',
    restarting ? 'restarting' : '',
    missing.join(','),
    wordmark,
    soViecNen,
  ].join('|');
  const hep = useHeaderHepDo(thanhRef, khoaNoiDung);

  /* --- Chip phiên bản ------------------------------------------------------------------------
   * Một chip cho cả hai việc: nói phiên bản, và nói engine có sẵn sàng không. Hai chip riêng thì
   * cái thứ hai chỉ xuất hiện khi hỏng — tức là một chỗ trên thanh header mà lúc bình thường
   * không ai biết nó tồn tại.
   * ------------------------------------------------------------------------------------------ */
  const tone = state === 'unreachable' ? 'red' : state === 'degraded' ? 'amber' : 'neutral';
  const alert = state === 'degraded' || state === 'unreachable';

  /* Tooltip mang DẤU BUILD (SH-10): «build 8d7010b 2026-08-22T09:05» — support hỏi «bản nào» là
     người dùng rê chuột lên chip đọc ra được, thay vì đoán theo giờ file DMG. */
  const buildTag = build ? ` · build ${build}` : '';
  const chipTitle =
    state === 'ok' && engine
      ? `${engine.app} ${engine.version} · api ${engine.apiVersion} · ${engine.platform}${buildTag}`
      : state === 'degraded'
        ? t('The engine is missing: {missing}', { missing: missing.join(', ') }) +
          (engine?.hint ? ` — run: ${engine.hint}` : '')
        : state === 'unreachable'
          ? (failReason?.detail ?? t('Cannot reach the retouch engine. Is the service running?')) + buildTag
          : t('Asking the engine…');

  const chip = (
    // `icon={null}` trên tone đỏ: Chip vẽ sẵn một chấm đặc cho red/green, và ở đây tam giác cảnh
    // báo đã là dấu hiệu phi-màu rồi — hai dấu hiệu chồng nhau trong 24px là nhiễu.
    <Chip
      tone={tone}
      shape="square"
      icon={alert ? <AlertTriangle /> : null}
      title={onShowHealth && alert ? undefined : chipTitle}
    >
      V{versionShort}
    </Chip>
  );

  /* ── SÁU MỤC PHỤ CỦA CỤM RETOUCH, DẠNG DỮ LIỆU ─────────────────────────────────────────────
     Một danh sách, hai hình dạng: sáu nút tròn trên thanh rộng, sáu dòng trong menu «…» khi thanh
     hẹp. Chỉ số 0…5 dùng thẳng ở nhánh rộng để giữ thứ tự với nút «trang trắng» chen vào giữa (giữa
     1 và 2) — danh sách KHÔNG được sắp lại; gate `check:header:hep` ghim đúng sáu khoá theo thứ tự.
     `mucCachNhin` là nguồn chung với `<HeaderViewControls>` — ba nút cách-nhìn chỉ có MỘT định nghĩa. */
  const [mucControlCenter, mucNgonNgu, mucChuDe] = mucCachNhin({
    t,
    lang,
    toggleLang,
    theme,
    onToggleTheme,
    onOpenControlCenter,
  });
  const mucPhu: MucHeader[] = [
    {
      /* HAI ĐƯỜNG NẠP ẢNH, HAI NÚT CẠNH NHAU: thư mục nạp CẢ LÔ, ảnh+ chọn TỪNG FILE. Tooltip nút thư
         mục phải nói chữ "thư mục" — không thì người mong chọn file gặp hộp thư mục tưởng app hỏng. */
      key: 'mo-thu-muc',
      icon: <FolderOpen />,
      label: t('Open a photo folder'),
      title: t('Open a photo folder — loads every photo inside ({key})', { key: mod('O') }),
      onClick: onOpenPhotos,
    },
    {
      key: 'them-anh',
      icon: <ImagePlus />,
      label: t('Add photos'),
      title: t('Add photos — pick individual files'),
      onClick: onAddPhotos,
    },
    mucControlCenter,
    {
      /* LƯỚI KHUÔN MẶT. Đặt cạnh nút chủ đề vì cùng loại: cả hai đổi CÁCH NHÌN chứ không đổi
         ảnh. Trạng thái bật phải thấy được từ xa — người dùng bật nó lên để kiểm tra rồi quên
         tắt, và một lưới xanh phủ mặt mà không rõ vì sao là một lỗi giả. `active` mang trạng
         thái ấy sang cả hai hình dạng: nút tròn được tô, dòng menu đổi màu chữ. */
      key: 'luoi-mat',
      icon: <ScanFace />,
      label: faceOverlay ? t('Hide the face mesh') : t('Show the face mesh'),
      title: t('Show the face mesh the AI is picking up'),
      onClick: onToggleFaceOverlay,
      active: faceOverlay,
    },
    mucNgonNgu,
    mucChuDe,
  ];

  return (
    /* FRAGMENT, KHÔNG PHẢI MỘT THẺ BỌC: dải báo «có bản mới» phải là con THỨ HAI của cùng cột flex mà
       `<header>` là con thứ nhất — mọi workspace đều đặt `{header}` như vậy (`Shell.tsx`,
       `CutWorkspace.tsx`, `DownloadWorkspace.tsx`). Bọc thêm một `<div>` là chèn một khối vào giữa cột
       và `flex-1` của thân tính sai. `<HeaderHepContext.Provider>` không sinh node DOM nào nên không phá
       luật này. Không có bản mới thì `UpdateBanner` trả `null`. */
    <HeaderHepContext.Provider value={hep}>
    {/* Khoảng cách giữa các cụm là thứ RẺ NHẤT để nhường: 16 → 8 lấy lại đúng 40 px (năm khe)
        mà không giấu đi một hành động nào. Chiều cao và padding ngang KHÔNG đổi — `px-6` canh
        thẳng với cột rail bên dưới, đổi nó là làm lệch cả bố cục để cứu 16 px. */}
    <header
      ref={thanhRef}
      className={cn(
        'relative flex h-shell-header shrink-0 items-center bg-surface px-6',
        hep ? 'gap-2' : 'gap-4',
      )}
    >
      {/* --- Thương hiệu: mark + wordmark + chip phiên bản, một khối, gap 8 ---------------------
          `min-w-0` cho phép khối này nhường chỗ (và cắt bằng ellipsis) thay vì đẩy nhóm hành động
          ra khỏi màn hình. NGƯỜI NHƯỜNG ĐẦU TIÊN của khuôn co ngang: wordmark cắt bằng ellipsis rồi
          tắt hẳn, còn logo và chip phiên bản KHÔNG BAO GIỜ co — chúng nói «app nào, engine sống
          không». */}
      <div className="flex min-w-0 items-center gap-2">
        <Logo size={28} className="shrink-0" />
        {/* `tracking-caps` đè lên −0.005em của `text-title`: chuỗi này là CHỮ HOA và không phải
            của ta để viết lại, nên luật caps thắng tracking của token.

            `min-w-0` bên cạnh `truncate` KHÔNG thừa: `truncate` cho phép item flex này co xuống
            0, nhưng chỉ khi bản thân nó cũng được phép — thiếu `min-w-0` thì trong một số nhánh
            bố cục nó giữ nguyên bề ngang tự nhiên và đẩy cả cụm hành động ra ngoài. Đây đúng là
            con đường đã sinh ra bug B-4. */}
        <h1
          className={cn(
            'min-w-0 truncate text-title tracking-caps text-ink',
            /* Ca chật nhất là cửa sổ 1024 px đúng lúc engine mất kết nối: ngoài logo + phiên
               bản còn cần nút kiểm lại. Tên workspace đã hiện ở bộ chuyển ngay giữa header,
               nên chỉ trong đúng ca này wordmark nhường hẳn; giữ `sr-only` để trình đọc màn
               hình vẫn gọi đúng tên app. */
            hep && state === 'unreachable' && 'sr-only',
          )}
        >
          {wordmark}
        </h1>

        {/* Việc nền (lô xoá watermark…) — sống lâu hơn panel và workspace sinh ra nó, nên đứng
            ở khối thương hiệu chung, TRƯỚC chip trạng thái engine của từng workspace. Rỗng thì
            không chiếm một pixel. */}
        <ChipTienTrinhNen
          workspace={workspace}
          hep={hep}
          doiWorkspace={(w) => {
            /* Cửa CÓ CANH của vỏ app (`switchWorkspace`): từ chối khi Cut đang render / Download
               đang tải — đổi lúc ấy là unmount, giết lô đang ghi. Store đổi đồng bộ, nên đọc lại
               ngay là biết cửa có cho qua không. */
            if (w !== workspace) onWorkspaceChange?.(w);
            return useStore.getState().workspace === w;
          }}
        />
        {status !== undefined ? (
          status
        ) : (
          <>
            {onShowHealth && alert ? (
              <button
                type="button"
                onClick={onShowHealth}
                title={chipTitle}
                aria-label={chipTitle}
                className="shrink-0 rounded-chip"
              >
                {chip}
              </button>
            ) : (
              chip
            )}

            {/* `missing[]` NGUYÊN VĂN, cạnh chip. Chỉ ở trạng thái `degraded` — `unreachable` thì
                không có gì để liệt kê. `max-w-64` chặn không cho một danh sách dài đẩy toggle
                workspace vào nhóm hành động: dòng này cắt bằng ellipsis, tooltip giữ bản đầy đủ. */}
            {state === 'degraded' && missing.length > 0 ? (
              <span className="max-w-64 truncate text-caption text-warn-ink" title={chipTitle}>
                {t('missing {list}', { list: missing.join(' · ') })}
              </span>
            ) : null}
            {state === 'unreachable' ? (
              /* CỤM ĐỎ NÓI ĐÚNG BỆNH (SH-03 / UX-01): câu từ `engineFailCopy`; ca thiếu Python
                 3.12 nút chính là «Mở bộ cài» (Restart không chữa được việc thiếu framework) và
                 nút phụ «Kiểm tra lại» cho sau khi cài xong. `max-w-72` + ellipsis: câu dài không
                 được đẩy toggle workspace ra khỏi thanh — tooltip giữ bản đầy đủ. */
              /* `min-w-0` KHÔNG kèm `shrink-0`: cụm này mang tới HAI nút chữ, và một cụm ~300px không chịu
                 co ở mép trái là cái đẩy nút XUẤT ra ngoài cửa sổ. Câu chẩn bệnh cắt bằng ellipsis
                 trước, hai nút giữ nguyên. */
              <span className="flex min-w-0 items-center gap-2">
                {!hep ? (
                  <span className="min-w-0 max-w-72 truncate text-caption text-ink-soft" title={chipTitle}>
                    {t(failCopy.caption, failCopy.captionVars)}
                  </span>
                ) : null}
                {failCopy.action === 'open-installer' ? (
                  hep ? (
                    <IconButton
                      size="sm"
                      variant="primary"
                      aria-label={t(failCopy.actionLabel)}
                      title={t(failCopy.actionLabel)}
                      onClick={doOpenInstaller}
                    >
                      <FolderOpen />
                    </IconButton>
                  ) : (
                    <Button size="sm" variant="primary" onClick={doOpenInstaller}>
                      {t(failCopy.actionLabel)}
                    </Button>
                  )
                ) : null}
                {hep ? (
                  <IconButton
                    size="sm"
                    variant="secondary"
                    aria-label={restarting ? t('Restarting…') : t('Check again')}
                    title={restarting ? t('Restarting…') : t('Check again')}
                    disabled={restarting}
                    onClick={doRestart}
                  >
                    <RefreshCw className={restarting ? 'animate-spin' : undefined} />
                  </IconButton>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={restarting}
                    onClick={doRestart}
                  >
                    {restarting
                      ? t('Restarting…')
                      : failCopy.retry
                        ? t('Check again')
                        : t(failCopy.actionLabel)}
                  </Button>
                )}
              </span>
            ) : null}
          </>
        )}
      </div>

      {/* Dải «buổi chụp» (mục 7) — chỉ Retouch truyền; hai workspace kia không đổi một pixel. */}
      {/* Không để flex ép cụm Buổi chụp + Album nhỏ hơn hai nút thật của nó (ép xuống thì vùng bấm
          Album chồng lên segment Fast Cut). Trạng thái engine hẹp đã có nhánh icon ở trên để nhường
          chỗ; cụm điều hướng sản phẩm phải giữ hộp bấm thật, không chỉ giữ hình vẽ. */}
      {buoiSlot ? <div className="shrink-0">{buoiSlot}</div> : null}

      {/* ═══ BỘ CHUYỂN WORKSPACE — GHIM CỨNG GIỮA THANH ═══════════════════════════════════════
          RA KHỎI DÒNG CHẢY: `absolute left-1/2 -translate-x-1/2` trên `<header relative>`, neo vào tâm
          của chính thanh — hai `flex-1` chỉ chia đều phần DƯ, nên bộ chuyển sẽ nhảy chỗ mỗi khi cụm
          trái/phải của từng workspace rộng khác nhau. Một `flex-1` ở lại để cụm phải vẫn sát mép phải.

          KHÔNG CHỒNG LÊN HAI BÊN: dưới 1360 px header tự gom cụm phụ vào «…» (`NGUONG_HEADER_HEP`),
          và ở 1024 px (cửa sổ nhỏ nhất) cụm trái ~300 + bộ chuyển ~300 + cụm phải ~260 = 860 px, còn
          dư. `pointer-events-none` trên lớp bọc để khoảng trống hai bên không nuốt cú bấm nào. */}
      <div className="flex-1" />

      <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
      <div className="pointer-events-auto">
      <SegmentedControl
        aria-label={t('Workspace')}
        value={workspace}
        onChange={onWorkspaceChange}
        /* Ở khung hẹp, dùng đúng biến thể 28 px sẵn có của design system. Bốn nhãn vẫn nguyên
           tên nhưng bớt 4 px đệm mỗi segment; phần chỗ trả lại đủ để thương hiệu, trạng thái
           engine và cụm Buổi chụp/Album không chồng vùng bấm lên nhau ở 1024 px. */
        size={hep ? 'sm' : 'md'}
        /* KHÔNG hứa ⌘W nữa. Trình duyệt (và webview Tauri) giữ ⌘W để ĐÓNG CỬA SỔ và không nhả
           cho `preventDefault()`, nên phím tắt này không bao giờ gắn được — mà tooltip thì vẫn
           in ra nó. Một tooltip hứa một phím không tồn tại dạy người dùng thôi tin mọi tooltip
           còn lại, và bảy tooltip khác ở thanh này vừa được nối thật (xem `useShortcuts`). */
        options={[
          /* Bốn nhãn CỐ Ý không dịch — tên riêng của bốn workspace, theo lệ trong `i18n.ts`. Thứ tự:
             Fast Cut · Retouch · Download · MiniMax. */
          { value: 'cut', label: 'Fast Cut', title: t('FastCut::Engine') },
          { value: 'retouch', label: 'Retouch', title: t('Retouch::Engine') },
          { value: 'download', label: 'Download', title: t('Download::Engine') },
          {
            value: 'minimax',
            /* ── CHỈ MiniMax mang icon ────────────────────────────────────────────────────────────
             * Ba workspace kia là chữ trần; icon ở đây nhỏ tới mức đọc như dấu nhấn của chữ:
             * `size-3.5` = 14px (ô icon của control 28px `h-control-sm` — chiều cao một segment),
             * `gap-1.5` = 6px.
             *
             * CHIỀU CAO THANH KHÔNG NHÚC NHÍCH — số học: `<header>` cao cứng `h-shell-header` (64),
             * track `h-control-md` (32), segment `h-control-sm` (28). Gate `check:minimax:ui-shell` đo
             * lại đúng ba class ấy trước/sau khi đổi workspace.
             *
             * `label` là ReactNode nên `textContent` của segment VẪN đúng chuỗi «MiniMax» (svg không góp
             * chữ). Icon `aria-hidden`: tên khả truy cập nằm ở chữ bên cạnh. `MiniMaxMark` dùng
             * `viewBox="0 0 24 24"` như mọi icon lucide (cách dựng ở đầu file đó). */
            label: (
              <span className="inline-flex items-center gap-1.5">
                <MiniMaxMark className="size-3.5 shrink-0" aria-hidden />
                MiniMax
              </span>
            ),
            title: t('MiniMax::Engine'),
          },
        ]}
      />
      </div>
      </div>

      {/* ── CHIP TIẾN ĐỘ + CHIP LỖI CỦA LÔ XUẤT — VÙNG CHUNG MỌI WORKSPACE ───────────────────────
          Ngay sau bộ chuyển workspace — chỗ DUY NHẤT mọi workspace đều vẽ (cụm actions mặc định bị
          workspace khác THAY qua ổ `actions`), nên đổi workspace giữa lô xuất vẫn thấy tiến độ. */}
      {jobPct !== null || dialogPct !== null ? (
        <Chip
          size="micro"
          shape="square"
          className="ml-2 shrink-0 text-mono-sm"
          title={(() => {
            if (!jobStage) return t('Exporting…');
            const tile = exportTileStage(jobStage);
            if (tile) return `${t('Exporting…')} ${t('Compositing tile {k}/{n}…', tile)}`;
            const nhan = EXPORT_STAGE_LABELS[jobStage];
            return nhan ? `${t('Exporting…')} ${t(nhan)}` : t('Exporting…');
          })()}
        >
          {jobPct ?? dialogPct}%
        </Chip>
      ) : null}

      {/* NÚT DỪNG CỦA LÔ ⌘E — cạnh chip %, cùng vùng chung mọi workspace.
          Khuôn của nút Dừng MiniMax (`CreateAction.tsx`): `ghost` + `SquareStop` + mờ khi đang dừng.
          Icon-only (nút chữ duy nhất của thanh là EXPORT; bề ngang header khan hiếm — §B4 của
          `LUAT-GIAO-DIEN.md`); `title`/`aria-label` gánh phần chữ. `sm` (28px): nó là em của chip %.
          Ăn 32px (28 + 4) CHỈ trong lúc có lô chạy; sàn đo được của thanh 786px so với `minWidth:
          1024` của cửa sổ Tauri — ai hạ `minWidth` thì phải đo lại cả thanh. */}
      {jobLive ? (
        <IconButton
          size="sm"
          variant="ghost"
          className="ml-1 shrink-0"
          aria-label={t('Stop')}
          title={jobCancelling ? t('Stopping…') : t('Stop the export')}
          disabled={jobCancelling}
          onClick={() => void cancelExport()}
        >
          <SquareStop />
        </IconButton>
      ) : null}

      {/* Chip lỗi của lô xuất nhanh. Chỉ hiện khi job HỎNG. BẤM LÀ TẮT — một chip đỏ không tắt
          được sẽ nằm lại suốt phiên sau MỘT lần xuất hỏng, và thứ lúc nào cũng đỏ thì thôi mang
          nghĩa. Cũng thuộc vùng chung: lô hỏng trong lúc đang đứng ở Fast Cut thì càng phải thấy. */}
      {jobState === 'failed' ? (
        <button
          type="button"
          onClick={dismissJob}
          title={`${jobError ?? t('The export failed')} — ${t('click to dismiss')}`}
          className="ml-2 shrink-0 rounded-chip"
        >
          <Chip tone="red" shape="square" icon={<AlertTriangle />}>
            <span className="block max-w-40 truncate">{jobError ?? t('The export failed')}</span>
          </Chip>
        </button>
      ) : null}

      <div className="flex-1" />

      {/* --- Nhóm hành động, gap 8 -------------------------------------------------------------
          BA CỤM, TRÁI SANG PHẢI:

            1. đi lại trong lịch sử   hoàn tác · làm lại · bảng lịch sử
            2. cách nhìn & thiết lập  mở ảnh · Control Center · lưới mặt · ngôn ngữ · sáng/tối ·
                                      xoá hết chỉnh sửa
            3. ĐƯA ẢNH RA KHỎI APP    lưu thiết lập xuất · EXPORT          ← sát mép phải

          Hành động cuối của một phiên ở đúng chỗ mắt tìm (mép phải). Vạch ngăn trước cụm 3 nói rằng
          hai nút bên phải là một cặp — icon lưu đặt CÁCH xuất, nút EXPORT xuất NGAY bằng thiết lập đó. */}
      {actions !== undefined ? (
        actions
      ) : (
      <div className="flex shrink-0 items-center gap-2">
        <IconButton
          aria-label={t('Undo')}
          title={t('Undo ({key})', { key: mod('Z') })}
          disabled={!canUndo}
          onClick={onUndo}
        >
          <Undo2 />
        </IconButton>
        <IconButton
          aria-label={t('Redo')}
          title={t('Redo ({key})', { key: mod('Shift+Z') })}
          disabled={!canRedo}
          onClick={onRedo}
        >
          <Redo2 />
        </IconButton>

        {/* BẢNG LỊCH SỬ — đứng ngay sau Undo/Redo vì cùng một việc: đi lại trong lịch sử. Hai nút
            kia đi từng bước, nút này mở cả danh sách và nhảy thẳng (I6).
            `relative z-50` trên vỏ: `Shell` xếp header và thân là hai khối TĨNH cạnh nhau, nên
            một popover không z-index sẽ bị thân vẽ đè lên — phần tử có `position` + `z-index`
            thì vẽ trên khối tĩnh bất kể thứ tự DOM. */}
        <div ref={historyRef} className="relative z-50">
          <IconButton
            aria-label={t('History')}
            title={t('History ({key})', { key: 'H' })}
            onClick={toggleHistory}
            className={historyOpen ? 'border-brand-line bg-brand-tint text-brand' : undefined}
          >
            <History />
          </IconButton>
          {/* MOUNT THEO ĐIỀU KIỆN, không phải `hidden`: bảng đăng ký selector của store, và một
              bảng đang đóng mà vẫn đăng ký là một lượt render thừa cho MỖI khung preview. */}
          {historyOpen ? (
            <div className="absolute right-0 top-full mt-2">
              <HistoryPanel onClose={closeHistory} />
            </div>
          ) : null}
        </div>

        {/* ── SÁU NÚT PHỤ — TRÊN THANH KHI RỘNG, TRONG «…» KHI HẸP ────────────────────────────
            Cụm DUY NHẤT chịu gom, vì sáu nút này đều là một `onClick` trần — không nút nào mở popover
            riêng. Undo/Redo, bảng lịch sử, «trang trắng» và xoá-hết đều mang popover (gom popover vào
            popover là chỗ hỏng), nên ở lại thanh. Cụm 3 (lưu thiết lập + XUẤT) không bao giờ được gom.
            THỨ TỰ ở cả hai hình dạng: thư mục · ảnh+ · [trang trắng] · Control Center · lưới mặt ·
            VI/EN · sáng/tối. Retouch gọi thẳng `mucCachNhin()` để bản rộng và bản gom đọc CÙNG MỘT
            định nghĩa; Cut/Download/MiniMax dùng `<HeaderViewControls>`. */}
        {hep ? (
          <>
            {onStartBlank ? (
              <StartPopover variant="icon" tone="header" placement="down" onBlankCanvas={onStartBlank} onCollage={onCollage} />
            ) : null}
            <HeaderOverflow nhan={t('More actions')} muc={mucPhu} />
          </>
        ) : (
          <>
            <NutMuc muc={mucPhu[0]} />
            <NutMuc muc={mucPhu[1]} />

            {/* «Bắt đầu từ trang trắng» — CÙNG menu với nút ở màn khởi động và footer. Đứng cuối cụm
                NẠP VÀO vì nó cũng là một đường tạo tài liệu. `placement="down"`: header ở trên cùng,
                dưới nó luôn dư chỗ. */}
            {onStartBlank ? (
              <StartPopover variant="icon" tone="header" placement="down" onBlankCanvas={onStartBlank} onCollage={onCollage} />
            ) : null}

            <NutMuc muc={mucPhu[2]} />
            <NutMuc muc={mucPhu[3]} />
            <NutMuc muc={mucPhu[4]} />
            <NutMuc muc={mucPhu[5]} />
          </>
        )}

        {/* Xoá hết chỉnh sửa là hành động phá huỷ duy nhất trên thanh này, nên nó mang màu nguy
            hiểm — nhưng ở dạng TINT, không phải nền đỏ đặc: một khối đỏ 32px cạnh nút chính màu
            xanh sẽ tranh mất chỗ của EXPORT. Viền và chữ đổi màu, nền chỉ đỏ khi rê chuột.
            BẤM KHÔNG XOÁ NGAY — mở hộp hỏi lại, xem khối `clearAsk` ở trên. `z-50` cùng lý do
            với bảng lịch sử: Shell xếp header và thân là hai khối tĩnh, popover không z-index
            sẽ bị thân vẽ đè lên. */}
        {/* Lời hộp phải nói ĐÚNG hành vi của `clearAllEdits`: nó chỉ đụng ẢNH ĐANG MỞ
            (commitParams đi qua `current()`), là MỘT bước Undo, và không chạm layer Design.
            Nói "cả lô" ở đây là doạ người dùng bằng một điều không xảy ra. */}
        <PopoverAnchor
          className="z-50"
          onDismiss={closeClearAsk}
          popover={
            clearAsk ? (
              <ConfirmPopover
                title={t('Clear every edit on this photo?')}
                detail={t('Every slider and brush on the current photo goes back to its default. One Undo step brings it all back.')}
                confirmLabel={t('Clear everything')}
                cancelLabel={t('Cancel')}
                onCancel={closeClearAsk}
                onConfirm={() => {
                  closeClearAsk();
                  onClearAll?.();
                }}
              />
            ) : null
          }
        >
          {/* KHÔNG ĐỎ Ở TRẠNG THÁI NGHỈ (luật §Đ của LUAT-GIAO-DIEN): bấm nút này chỉ MỞ HỘP HỎI LẠI. Ba
              bậc nói đúng ba việc: NGHỈ = nút phụ như mọi nút phụ · RÊ CHUỘT = «cái này phá huỷ» (ý
              định, cùng bậc với nút xoá của dải phim) · ĐÃ MỞ HỘP HỎI LẠI = đỏ đầy, vì việc phá huỷ
              ĐANG chờ một cú bấm nữa. */}
          <IconButton
            variant="secondary"
            aria-label={t('Clear all edits')}
            title={t('Clear all edits ({key})', { key: mod('Shift+R') })}
            onClick={requestClearAll}
            className={
              clearAsk
                ? 'border-danger-line bg-danger-tint text-danger'
                : 'hover:border-danger-line hover:bg-danger-tint hover:text-danger'
            }
          >
            <Eraser />
          </IconButton>
        </PopoverAnchor>

        {/* ── CỤM 3 · ĐƯA ẢNH RA KHỎI APP — sát mép phải ─────────────────────────────────── */}
        <Divider orientation="vertical" className="mx-1" />

        <IconButton
          variant="secondary"
          aria-label={t('Export settings')}
          title={t('Export settings ({key})', { key: mod('Shift+E') })}
          onClick={onOpenExportDialog}
        >
          <Save />
        </IconButton>

        {/* NÚT CHÍNH DUY NHẤT. Nhãn `text-label` (11px caps, tracking dương) chứ không phải
            `text-body-md` — nó đè token chữ của Button sạch sẽ vì cả hai nằm cùng nhóm merge.
            Chip đếm: cao 20 (`micro`), padding-x 6, nền `surface` chữ `brand-ink`, chữ mono để
            con số không nhảy khi đổi từ 4 sang 12.

            Bấm là XUẤT NGAY, không mở hộp thoại. Muốn đổi thiết lập thì bấm icon lưu bên trái. */}
        <Button
          variant="primary"
          className="text-label"
          disabled={effectiveCount === 0}
          onClick={onExport}
          title={
            effectiveCount === 0
              ? t('Nothing to export yet — edit a photo, or select photos in the filmstrip')
              : /* Khổ xuất đứng NGAY TRONG tooltip (X8), và từ 07/08 đêm cả ĐÍCH XUẤT (E2) —
                   «Xuất 4 ảnh ngay (⌘E) — 2560 px → Desktop»: nút này không mở hộp thoại nào,
                   nên đây là chỗ duy nhất nói trước khổ file lẫn nơi file sẽ nằm. Ca rơi-về
                   (đếm §5.1 = 0 nhưng có tài liệu đang mở) dùng câu riêng: phải nói rõ nó xuất
                   TẤM ĐANG MỞ chứ không phải một lô nào đó vô hình. */
                exportCount === 0
                ? t('Export the open photo now ({key}) — {size} → {dest}', {
                    key: mod('E'),
                    size: exportSizeLabel,
                    dest: exportDest,
                  })
                : t(
                    exportCount === 1
                      ? 'Export {count} photo now ({key}) — {size} → {dest}'
                      : 'Export {count} photos now ({key}) — {size} → {dest}',
                    { count: exportCount, key: mod('E'), size: exportSizeLabel, dest: exportDest },
                  )
          }
          trailing={
            <Chip size="micro" shape="square" className="bg-surface px-1.5 text-mono-sm text-brand-ink">
              {effectiveCount}
            </Chip>
          }
        >
          {t('EXPORT')}
        </Button>

      </div>
      )}
    </header>
    <UpdateBanner />
    <SuCoBanner />
    </HeaderHepContext.Provider>
  );
}
