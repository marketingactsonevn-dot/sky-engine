/**
 * SỔ PHÍM TẮT CỦA CẢ APP — một hợp đồng, bốn workspace.
 *
 * ================================================================================================
 * VÌ SAO CÓ FILE NÀY (lệnh Boss 07/09)
 * ================================================================================================
 * «hiện tại mục Shortcut chỉ đang có ở tab Fast Cut Engine, chứ chưa có ở bên các Workspace còn
 * lại; mỗi workspace đều cần có Shortcut và mục chỉnh Shortcut như vầy, ngoài các chức năng có
 * thể universal cho toàn app như copy, paste, ect... thì mỗi workspace sẽ có những phím tắt riêng
 * vì chức năng khác nhau».
 *
 * Trước hôm nay app có HAI bảng phím và MỘT nửa cơ chế:
 *   · Fast Cut — `cut/shortcuts/shortcutBindings.ts`: sổ thật, đổi được, lưu được.
 *   · Retouch  — `components/ShortcutsOverlay.tsx`: một danh sách CHẾT, chỉ để đọc, không đổi
 *                được một phím nào, và phải chép tay theo `hooks/useShortcuts.ts`.
 *   · Download · MiniMax — không có gì.
 * File này là sổ chung cho ba phạm vi còn lại + phạm vi «chung», và ĐỌC LẠI sổ Fast Cut thay vì
 * chép nó: hai bản sao của cùng một danh sách là hai bản sẽ lệch nhau ở lượt sửa thứ ba.
 *
 * ================================================================================================
 * LUẬT BẤT DI BẤT DỊCH: SỔ NÀY LÀ BẢN SAO CỦA SỰ THẬT
 * ================================================================================================
 * Mỗi dòng dưới đây phải grep ra được MỘT handler đang sống. Đây là luật kế thừa nguyên văn từ
 * `ShortcutsOverlay` («bảng này là bản sao của sự thật, không phải danh sách ước mơ») và nó còn
 * nghiêm hơn ở đây, vì bảng này không chỉ KÊ phím — nó GÁN phím: một dòng không có handler là một
 * ô người dùng gán phím vào rồi bấm mãi không ra gì.
 *
 * Ai gỡ một handler thì phải gỡ dòng của nó ở đây. Cổng `check:cut:phimtat`
 * (`app/scripts/cut/verify-phimtat.ts`, dựng 12/09) canh chiều ngược lại — và nó canh HAI VẾ, vì
 * sổ có hai quyển và hai cách tra: 42 dòng chung/retouch/download/minimax phải grep ra ít nhất
 * một nơi đọc ngoài hai file sổ, còn 34 dòng Fast Cut (id sinh động bằng `cut.${d.id}`, không
 * chuỗi nào để grep) được so thẳng với nhãn `case '…'` trong switch của `useKeyboardShortcuts.ts`,
 * hai chiều. Trước 12/09 câu này khai một cổng KHÔNG TỒN TẠI: luật đứng sau cả bảng phím chỉ được
 * giữ bằng trí nhớ, trong khi chú thích thì bảo người sau rằng đã có người canh.
 *
 * ================================================================================================
 * BỐN PHẠM VI, VÀ VÌ SAO «CHUNG» KHÔNG PHẢI LÀ WORKSPACE THỨ NĂM
 * ================================================================================================
 * `chung` là những phím sống trong `Header` — component DUY NHẤT có mặt ở cả bốn workspace, nên
 * `hooks/useShortcuts.ts` gắn ở đó là cửa thật của chúng. Chúng KHÔNG bao giờ hiện một mình: bảng
 * phím của mỗi workspace luôn bày `chung` + phạm vi của workspace ấy, vì với người dùng đứng
 * trong Download thì «⌘, mở Trung tâm cấu hình» cũng là một phím tắt của Download.
 *
 * Xung đột cũng tính theo đúng cặp ấy: một phím của Retouch được phép trùng phím của MiniMax (hai
 * màn không bao giờ cùng nghe), nhưng KHÔNG được trùng một phím `chung`.
 *
 * ================================================================================================
 * FAST CUT ĐI CỬA RIÊNG, CÓ CHỦ Ý
 * ================================================================================================
 * Phạm vi `cut` KHÔNG lưu ở khoá của file này. Nó uỷ thác toàn bộ cho
 * `cut/shortcuts/shortcutBindings.ts` (khoá `fastcut.shortcuts.v1`) vì hai lẽ:
 *   1. Boss đã gán phím riêng ở đó rồi — dời khoá là xoá sạch tuỳ chỉnh của người dùng.
 *   2. `cut/hooks/useKeyboardShortcuts.ts` đọc thẳng sổ ấy. Ép nó qua một tầng mới
 *      trong cùng lượt redesign giao diện là gộp hai rủi ro vào một cú.
 * Nên: sổ này ĐỌC Fast Cut qua adapter, GHI Fast Cut qua chính hàm của Fast Cut. Một sự thật,
 * hai kho — và mỗi kho vẫn chỉ có một người ghi.
 */

import {
  SHORTCUT_DEFINITIONS,
  findShortcutConflict as timXungDotCut,
  formatShortcutChord,
  readShortcutBindings,
  replaceConflictingShortcut,
  resetAllShortcutBindings,
  resetShortcutBinding,
  setShortcutBinding,
  shortcutChordFromEvent,
  SHORTCUTS_CHANGED_EVENT,
} from '../../cut/shortcuts/shortcutBindings';
import type { ShortcutActionId } from '../../cut/shortcuts/shortcutBindings';

export type PhamVi = 'chung' | 'cut' | 'retouch' | 'download' | 'minimax';

/** Một hàng trong bảng. `nhom`, `nhan`, `ghiChu` là KHOÁ i18n, không phải chữ đã dịch. */
export interface DinhNghiaPhim {
  id: string;
  phamVi: PhamVi;
  nhom: string;
  nhan: string;
  macDinh: readonly string[];
  /**
   * KHÔNG GÁN LẠI ĐƯỢC. Không phải để «khoá cho chắc»: đây là những phím mà bản thân cơ chế của
   * chúng không đi qua sổ nào — Escape là luật của mọi listener huỷ/đóng, mũi tên khi đang chọn
   * một lớp phủ là một nhánh đứng TRƯỚC bảng phím. Kê ra để người dùng BIẾT chúng tồn tại; bảng
   * bày chúng trong một mục riêng có ổ khoá, không cho bấm vào để gán.
   */
  coDinh?: boolean;
  /* ⚠ Với dòng `coDinh`, `macDinh` là CHỮ ĐỂ HIỆN, không phải mã phím: nó không đi qua phép so
     khớp nào (`khopPhim` bỏ qua dòng cố định), mà `nhanHopPhim` chỉ dịch những mã có trong bảng
     của nó — nên «ArrowLeft…ArrowDown» sẽ hiện ra nguyên si như thế. Viết thẳng «← → ↑ ↓». */
  /** Một câu ngữ cảnh: «khi tab Thiết kế đang mở», «áp cho các ảnh đang chọn»… */
  ghiChu?: string;
  /**
   * TỔ HỢP MÀ DÒNG NÀY CHIẾM — chỉ khai ở dòng `coDinh` (08/09, audit Astra §4.7).
   *
   * `macDinh` của một dòng cố định là CHỮ ĐỂ HIỆN («1…9», «← → ↑ ↓»), không phải mã phím — nên
   * `timXungDot` không so nó với gì được, và người dùng gán được `Digit5` cho Undo. Lúc ấy Undo
   * chạy, còn phím đổi tab số 5 im lặng chết: hai việc tranh nhau một phím mà không cửa nào báo.
   *
   * Trường này khai đúng những mã phím ấy để `phimCam` từ chối NGAY LÚC GÁN — audit §4.7:
   * «chặn/lý giải tổ hợp không hỗ trợ ngay lúc gán, thay vì lưu rồi im lặng».
   */
  hopCam?: readonly string[];
}

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   PHẠM VI «CHUNG» — bốn workspace đều nghe, handler ở `hooks/useShortcuts.ts` (gắn trong Header)
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
const CHUNG: readonly DinhNghiaPhim[] = [
  { id: 'chung.hub', phamVi: 'chung', nhom: 'App', nhan: 'Config Hub', macDinh: ['Mod+Comma'] },
  { id: 'chung.wsCut', phamVi: 'chung', nhom: 'App', nhan: 'Go to Fast Cut', macDinh: ['Mod+Digit1'] },
  { id: 'chung.wsRetouch', phamVi: 'chung', nhom: 'App', nhan: 'Go to Retouch', macDinh: ['Mod+Digit2'] },
  { id: 'chung.wsDownload', phamVi: 'chung', nhom: 'App', nhan: 'Go to Download', macDinh: ['Mod+Digit3'] },
  { id: 'chung.wsMiniMax', phamVi: 'chung', nhom: 'App', nhan: 'Go to MiniMax', macDinh: ['Mod+Digit4'] },
  { id: 'chung.toHon', phamVi: 'chung', nhom: 'Interface', nhan: 'Make the whole interface larger', macDinh: ['Shift+Equal'] },
  { id: 'chung.nhoHon', phamVi: 'chung', nhom: 'Interface', nhan: 'Make the whole interface smaller', macDinh: ['Shift+Minus'] },
  { id: 'chung.bangPhim', phamVi: 'chung', nhom: 'Interface', nhan: 'This shortcut sheet', macDinh: ['Shift+Slash'] },
  {
    id: 'chung.esc', phamVi: 'chung', nhom: 'Fixed keys', nhan: 'Close the open dialog or panel',
    macDinh: ['Escape'], coDinh: true, hopCam: ['Escape'],
    ghiChu: 'Escape is the cancel key of every listener in the app, so it is never rebound.',
  },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   RETOUCH — handler ở `hooks/useShortcuts.ts` (nhánh sau cửa chặn workspace) và `Viewer.tsx`
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
const RETOUCH: readonly DinhNghiaPhim[] = [
  { id: 'retouch.undo', phamVi: 'retouch', nhom: 'Editing', nhan: 'Undo', macDinh: ['Mod+KeyZ'] },
  { id: 'retouch.redo', phamVi: 'retouch', nhom: 'Editing', nhan: 'Redo', macDinh: ['Mod+Shift+KeyZ'] },
  { id: 'retouch.xoaHet', phamVi: 'retouch', nhom: 'Editing', nhan: 'Clear all edits', macDinh: ['Mod+Shift+KeyR'] },
  { id: 'retouch.chepChinh', phamVi: 'retouch', nhom: 'Editing', nhan: 'Copy edits', macDinh: ['Mod+Shift+KeyC'] },
  { id: 'retouch.danChinh', phamVi: 'retouch', nhom: 'Editing', nhan: 'Paste edits to selected photos', macDinh: ['Mod+Shift+KeyV'] },

  { id: 'retouch.moAnh', phamVi: 'retouch', nhom: 'Photos', nhan: 'Open photos', macDinh: ['Mod+KeyO'] },
  { id: 'retouch.xuatNgay', phamVi: 'retouch', nhom: 'Photos', nhan: 'Export now', macDinh: ['Mod+KeyE'] },
  { id: 'retouch.hopXuat', phamVi: 'retouch', nhom: 'Photos', nhan: 'Export dialog', macDinh: ['Mod+Shift+KeyE'] },
  { id: 'retouch.chonHet', phamVi: 'retouch', nhom: 'Photos', nhan: 'Select all visible photos', macDinh: ['Mod+KeyA'] },
  { id: 'retouch.anhTruoc', phamVi: 'retouch', nhom: 'Photos', nhan: 'Previous photo', macDinh: ['Comma', 'ArrowLeft'] },
  { id: 'retouch.anhSau', phamVi: 'retouch', nhom: 'Photos', nhan: 'Next photo', macDinh: ['Period', 'ArrowRight'] },

  {
    id: 'retouch.giu', phamVi: 'retouch', nhom: 'Culling', nhan: 'Keep', macDinh: ['KeyP'],
    ghiChu: 'Applies to the selected photos, or to the open photo when nothing is selected. Flags are labels only — no file on disk is ever touched.',
  },
  { id: 'retouch.loai', phamVi: 'retouch', nhom: 'Culling', nhan: 'Reject', macDinh: ['KeyX'] },
  { id: 'retouch.boCo', phamVi: 'retouch', nhom: 'Culling', nhan: 'Clear the flag', macDinh: ['KeyU'] },
  { id: 'retouch.luoi', phamVi: 'retouch', nhom: 'Culling', nhan: 'Grid ↔ single photo', macDinh: ['KeyG'] },

  { id: 'retouch.vuaKhung', phamVi: 'retouch', nhom: 'View', nhan: 'Fit to window', macDinh: ['KeyF'] },
  { id: 'retouch.soSanh', phamVi: 'retouch', nhom: 'View', nhan: 'Compare before / after', macDinh: ['KeyB'] },
  { id: 'retouch.lichSu', phamVi: 'retouch', nhom: 'View', nhan: 'History panel', macDinh: ['KeyH'] },
  /* HM-AI-28 (b) · HM-RT-17 — lớp phủ vùng nét; ⇧F cạnh F «Vừa khung» (F = focus). */
  { id: 'retouch.soiNet', phamVi: 'retouch', nhom: 'View', nhan: 'Focus peaking', macDinh: ['Shift+KeyF'] },
  {
    id: 'retouch.liec', phamVi: 'retouch', nhom: 'Fixed keys', nhan: 'Hold to peek at the original',
    macDinh: ['Backslash'], coDinh: true, hopCam: ['Backslash'],
    ghiChu: 'It is a HOLD, not a press: the viewer watches keydown and keyup of the same physical key.',
  },
  {
    id: 'retouch.sao', phamVi: 'retouch', nhom: 'Fixed keys', nhan: 'Rate 1–5 stars, Shift+0 clears',
    macDinh: ['⇧1…⇧5'], coDinh: true,
    hopCam: ['Shift+Digit0', 'Shift+Digit1', 'Shift+Digit2', 'Shift+Digit3', 'Shift+Digit4', 'Shift+Digit5'],
  },
  {
    id: 'retouch.tab', phamVi: 'retouch', nhom: 'Fixed keys', nhan: 'Switch tabs, in rail order',
    macDinh: ['1…9'], coDinh: true,
    hopCam: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'],
  },
  {
    /* HM-RT-30: `[` `]` của cọ sống trong CHÍNH lớp phủ đang cầm cọ (`MaskOverlay`,
       `design/MatVe.PaintSurface`) — chỉ nghe khi cọ đang trên ảnh, nên không qua sổ. Kê ở đây để
       người dùng biết, và để `hopCam` chặn ai gán `[`/`]` cho việc khác của Retouch rồi hai việc
       tranh nhau một phím mà không cửa nào báo. */
    id: 'retouch.coCo', phamVi: 'retouch', nhom: 'Fixed keys',
    nhan: 'Brush size smaller / larger; with Shift: softer / harder',
    macDinh: ['[ ]', '⇧[ ⇧]'], coDinh: true,
    hopCam: ['BracketLeft', 'BracketRight', 'Shift+BracketLeft', 'Shift+BracketRight'],
    ghiChu: 'Works while a brush is on the photo. Right-drag sideways on the photo does the same with the mouse (Shift: softness). Softness applies to the Design brushes; the Retouch local brush has size only.',
  },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   DOWNLOAD — handler ở `download/hooks/usePhimTatDownload.ts`, gọi thẳng action của store
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
const DOWNLOAD: readonly DinhNghiaPhim[] = [
  { id: 'download.oNhap', phamVi: 'download', nhom: 'Queue', nhan: 'Jump to the link box', macDinh: ['Mod+KeyL'] },
  { id: 'download.chayHet', phamVi: 'download', nhom: 'Queue', nhan: 'Start every waiting item', macDinh: ['Mod+Enter'] },
  { id: 'download.dungHet', phamVi: 'download', nhom: 'Queue', nhan: 'Stop everything', macDinh: ['Mod+Period'] },
  { id: 'download.donXong', phamVi: 'download', nhom: 'Queue', nhan: 'Clear the finished items', macDinh: ['Mod+Shift+KeyK'] },
  { id: 'download.boMuc', phamVi: 'download', nhom: 'Queue', nhan: 'Remove the selected item', macDinh: ['Delete', 'Backspace'] },
  { id: 'download.chayMuc', phamVi: 'download', nhom: 'Queue', nhan: 'Start the selected item', macDinh: ['Enter'] },
  { id: 'download.huyMuc', phamVi: 'download', nhom: 'Queue', nhan: 'Cancel the selected item', macDinh: ['Period'] },
  { id: 'download.mucTruoc', phamVi: 'download', nhom: 'Queue', nhan: 'Previous item', macDinh: ['ArrowUp'] },
  { id: 'download.mucSau', phamVi: 'download', nhom: 'Queue', nhan: 'Next item', macDinh: ['ArrowDown'] },
  { id: 'download.danLink', phamVi: 'download', nhom: 'Clipboard', nhan: 'Take the link from the clipboard', macDinh: ['Mod+Shift+KeyV'] },
];

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   MINIMAX — handler ở `minimax/hooks/usePhimTatMiniMax.ts`, gọi `services/generateService.ts`
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
const MINIMAX: readonly DinhNghiaPhim[] = [
  { id: 'minimax.oNhap', phamVi: 'minimax', nhom: 'Create', nhan: 'Jump to the prompt box', macDinh: ['Mod+KeyL'] },
  { id: 'minimax.tao', phamVi: 'minimax', nhom: 'Create', nhan: 'Generate the video', macDinh: ['Mod+Enter'] },
  { id: 'minimax.huy', phamVi: 'minimax', nhom: 'Create', nhan: 'Cancel the run', macDinh: ['Mod+Period'] },
  { id: 'minimax.moKetQua', phamVi: 'minimax', nhom: 'Create', nhan: 'Open the finished video', macDinh: ['Mod+KeyO'] },
  { id: 'minimax.nhaRam', phamVi: 'minimax', nhom: 'Engine', nhan: 'Release memory', macDinh: ['Mod+Shift+KeyR'] },
  { id: 'minimax.khay', phamVi: 'minimax', nhom: 'Library', nhan: 'Open the library drawer', macDinh: ['Mod+KeyJ'] },
];

/** Sổ Fast Cut, đọc qua adapter — xem khối «FAST CUT ĐI CỬA RIÊNG» ở đầu file. */
function cutDinhNghia(): DinhNghiaPhim[] {
  return SHORTCUT_DEFINITIONS.map((d) => ({
    id: `cut.${d.id}`,
    phamVi: 'cut' as const,
    nhom: d.group,
    nhan: d.label,
    macDinh: d.defaults,
  }));
}

/** Năm phím cố định của Fast Cut (C-16; HM-FC-05 thêm ⌘ khi kéo) — không nằm trong `SHORTCUT_DEFINITIONS` vì không gán được. */
const CUT_CO_DINH: readonly DinhNghiaPhim[] = [
  {
    id: 'cut.coDinh.esc', phamVi: 'cut', nhom: 'Fixed keys', coDinh: true, macDinh: ['Escape'],
    nhan: 'Deselect the overlay or music you are editing; cancel a drag or trim; leave the blade tool; close a dialog',
  },
  {
    id: 'cut.coDinh.nudge', phamVi: 'cut', nhom: 'Fixed keys', coDinh: true, macDinh: ['← → ↑ ↓'],
    nhan: 'Nudge it 1% of the frame; Shift = 5%',
  },
  {
    id: 'cut.coDinh.doiTenClip', phamVi: 'cut', nhom: 'Fixed keys', coDinh: true, macDinh: ['Double-click a clip'],
    nhan: 'Rename it in place',
  },
  {
    id: 'cut.coDinh.moLopPhu', phamVi: 'cut', nhom: 'Fixed keys', coDinh: true, macDinh: ['Double-click an overlay'],
    nhan: 'Open its properties with the text ready to edit',
  },
  /* HM-FC-05: kéo lớp trên khung xem hít vào tâm/mép khung và lớp khác; giữ ⌘ trong cú kéo là tạm không hít.
     Handler: cú kéo thân ở `VideoPlayer.tsx` (đọc `moveEvent.metaKey`). */
  {
    id: 'cut.coDinh.keoKhongHit', phamVi: 'cut', nhom: 'Fixed keys', coDinh: true, macDinh: ['⌘ + drag on the viewer'],
    nhan: 'Move an overlay without snapping to the centre or the edges',
  },
];

/**
 * MỌI dòng của một workspace: `chung` trước, phạm vi riêng sau.
 *
 * Thứ tự có ý nghĩa và không được đảo: người dùng mở bảng là để tìm một việc, và những phím sống
 * ở mọi màn hình là những phím họ đã biết — đặt chúng trước là đặt cái quen trước cái lạ.
 */
export function dinhNghiaCua(pv: Exclude<PhamVi, 'chung'>): DinhNghiaPhim[] {
  const rieng =
    pv === 'cut' ? [...cutDinhNghia(), ...CUT_CO_DINH]
      : pv === 'retouch' ? [...RETOUCH]
        : pv === 'download' ? [...DOWNLOAD]
          : [...MINIMAX];
  return [...CHUNG, ...rieng];
}

/* ── KHO: một khoá cho ba phạm vi, Fast Cut uỷ thác ────────────────────────────────────────── */

const KHOA = 'sky.phimtat.v1';
const PHIEN_BAN = 1;
export const PHIM_TAT_DOI = 'sky:phimtat-doi';

interface KhoLuu {
  version: number;
  ghiDe: Record<string, string[]>;
}

function docGhiDe(): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = JSON.parse(window.localStorage.getItem(KHOA) ?? 'null') as KhoLuu | null;
    if (!raw || raw.version !== PHIEN_BAN || typeof raw.ghiDe !== 'object' || !raw.ghiDe) return {};
    const sach: Record<string, string[]> = {};
    for (const [id, hop] of Object.entries(raw.ghiDe)) {
      if (!Array.isArray(hop) || !hop.every((c) => typeof c === 'string')) continue;
      sach[id] = [...new Set(hop)];
    }
    return sach;
  } catch {
    /* Blob hỏng thì về mặc định — KHÔNG toast ở đây: hàm này chạy trong lúc render của bảng, và
       một `set()` của store giữa render là cảnh báo React (bài học C-15 của bản Fast Cut). Bảng
       có nút «Đặt lại tất cả» là đường thoát nhìn thấy được. */
    return {};
  }
}

function ghiGhiDe(ghiDe: Record<string, string[]>): void {
  if (typeof window === 'undefined') return;
  const payload: KhoLuu = { version: PHIEN_BAN, ghiDe };
  window.localStorage.setItem(KHOA, JSON.stringify(payload));
  window.dispatchEvent(new CustomEvent(PHIM_TAT_DOI));
}

/** `cut.<id>` ⇒ `<id>` của sổ Fast Cut; null nếu không phải dòng của Fast Cut. */
function idCut(id: string): ShortcutActionId | null {
  return id.startsWith('cut.') && !id.startsWith('cut.coDinh.')
    ? (id.slice(4) as ShortcutActionId)
    : null;
}

/** Tổ hợp phím ĐANG áp cho mọi dòng của một workspace. */
export function docPhim(pv: Exclude<PhamVi, 'chung'>): Record<string, readonly string[]> {
  const ghiDe = docGhiDe();
  const cut = pv === 'cut' ? readShortcutBindings() : null;
  const ra: Record<string, readonly string[]> = {};
  for (const d of dinhNghiaCua(pv)) {
    const cid = idCut(d.id);
    if (cid && cut) ra[d.id] = cut[cid] ?? d.macDinh;
    else ra[d.id] = Object.prototype.hasOwnProperty.call(ghiDe, d.id) ? ghiDe[d.id]! : d.macDinh;
  }
  return ra;
}

export function datPhim(id: string, hop: string): void {
  const cid = idCut(id);
  if (cid) {
    setShortcutBinding(cid, hop);
    return;
  }
  const ghiDe = docGhiDe();
  ghiDe[id] = [hop];
  ghiGhiDe(ghiDe);
}

/**
 * Gán `hop` cho `id` và TƯỚC nó khỏi `idCu` — một phím một việc, không có hai chủ.
 *
 * ĐỒNG BỘ TỪ ĐẦU TỚI CUỐI, và đó không phải chi tiết phong cách: bảng gọi hàm này rồi ĐỌC LẠI sổ
 * ngay dòng sau (`setBang(docPhim(...))`). Bản đầu 07/09 nạp `replaceConflictingShortcut` bằng
 * `import()` động — một lời hứa — nên lượt đọc lại chạy TRƯỚC lượt ghi và bảng vẽ ra dữ liệu cũ:
 * người dùng bấm «Thay» rồi thấy phím không đổi. Nhập tĩnh, hết ca ấy.
 */
export function doiPhimCuaNguoiKhac(id: string, hop: string, idCu: string): void {
  const cid = idCut(id);
  const cidCu = idCut(idCu);
  if (cid && cidCu) {
    // Cả hai đều của Fast Cut: đi đúng một lượt ghi của sổ ấy, không hai lượt.
    replaceConflictingShortcut(cid, hop, cidCu);
    return;
  }
  if (cidCu) setShortcutBinding(cidCu, ''); // nhường phím: dòng cũ về «chưa gán»
  else {
    const ghiDe = docGhiDe();
    ghiDe[idCu] = [];
    ghiGhiDe(ghiDe);
  }
  datPhim(id, hop);
}

export function traVePhim(id: string): void {
  const cid = idCut(id);
  if (cid) {
    resetShortcutBinding(cid);
    return;
  }
  const ghiDe = docGhiDe();
  delete ghiDe[id];
  ghiGhiDe(ghiDe);
}

/** Trả CẢ workspace về mặc định. Fast Cut xoá khoá của nó; ba phạm vi kia xoá đúng phần của mình. */
export function traVeTatCa(pv: Exclude<PhamVi, 'chung'>): void {
  if (pv === 'cut') resetAllShortcutBindings();
  const ghiDe = docGhiDe();
  let doi = false;
  for (const d of dinhNghiaCua(pv)) {
    if (Object.prototype.hasOwnProperty.call(ghiDe, d.id)) {
      delete ghiDe[d.id];
      doi = true;
    }
  }
  if (doi) ghiGhiDe(ghiDe);
  else window.dispatchEvent(new CustomEvent(PHIM_TAT_DOI));
}

export function daDoiPhim(d: DinhNghiaPhim, dang: Record<string, readonly string[]>): boolean {
  const cu = dang[d.id] ?? d.macDinh;
  return cu.length !== d.macDinh.length || cu.some((c, i) => c !== d.macDinh[i]);
}

/**
 * DÒNG NÀO ĐANG GIỮ `hop` — trong cùng workspace (đã gồm `chung`).
 *
 * Fast Cut có hàm dò xung đột riêng và nó soi TOÀN BỘ sổ Fast Cut, kể cả dòng không hiện trong
 * bảng đang mở; gọi nó cho phạm vi `cut` là để không bỏ sót, chứ không phải để tiết kiệm mã.
 */
export function timXungDot(
  id: string,
  hop: string,
  pv: Exclude<PhamVi, 'chung'>,
  dang: Record<string, readonly string[]>,
): string | null {
  const cid = idCut(id);
  if (cid && pv === 'cut') {
    const va = timXungDotCut(cid, hop, readShortcutBindings());
    if (va) return `cut.${va}`;
  }
  for (const d of dinhNghiaCua(pv)) {
    if (d.id === id || d.coDinh) continue;
    if (idCut(d.id) && cid) continue; // đã hỏi sổ Fast Cut ở trên rồi
    if ((dang[d.id] ?? d.macDinh).includes(hop)) return d.id;
  }
  return null;
}

/**
 * MÃ PHÍM SUY RA TỪ `event.key` — đường LÙI khi `event.code` rỗng.
 *
 * ================================================================================================
 * ĐÂY KHÔNG PHẢI PHÒNG XA, NÓ ĐÃ ĐO ĐƯỢC
 * ================================================================================================
 * `hooks/useShortcuts.ts` ghi từ trước (khối `digitOf`): «bộ điều khiển trình duyệt dùng để kiểm
 * bản này bắn sự kiện tổng hợp với `code: ""` … và mọi cách gõ đi qua một tầng tổng hợp (một số
 * IME, điều khiển từ xa, kịch bản tự động) cũng vậy».
 *
 * Bản Retouch cũ so thẳng `event.key`, nên nó miễn nhiễm. Lượt 07/09 đưa nó qua sổ phím — mà sổ
 * lưu theo `code` — nên nếu chỉ có `code` thì cùng lúc ấy tám hành vi chết trên mọi nguồn sự kiện
 * tổng hợp. `check:retouch` bắt đúng tám ca ấy ngay lượt chạy đầu (⌘Z, ⌘A, G, X, U…), và bản vá
 * KHÔNG phải là sửa gate cho hợp mã: đây là một đường lùi có thật của người dùng thật.
 *
 * Bảng dưới đây chỉ dịch những phím mà `key` nói ĐỦ để suy ra vị trí. `⇧1` ra `!`/`"`/`¤` tuỳ bố
 * cục nên KHÔNG suy được — và không cần: chấm sao là phím `coDinh`, đi nhánh `digitOf` riêng.
 */
const MA_TU_KEY: Record<string, string> = {
  ',': 'Comma', '<': 'Comma',
  '.': 'Period', '>': 'Period',
  '/': 'Slash', '?': 'Slash',
  '\\': 'Backslash', '|': 'Backslash',
  '-': 'Minus', '_': 'Minus',
  '=': 'Equal', '+': 'Equal',
  '`': 'Backquote', '~': 'Backquote',
  '[': 'BracketLeft', '{': 'BracketLeft',
  ']': 'BracketRight', '}': 'BracketRight',
  ';': 'Semicolon', ':': 'Semicolon',
  "'": 'Quote', '"': 'Quote',
  ' ': 'Space',
};

function maPhim(event: KeyboardEvent): string {
  if (event.code) return event.code;
  const k = event.key;
  if (/^[a-zA-Z]$/.test(k)) return `Key${k.toUpperCase()}`;
  if (/^[0-9]$/.test(k)) return `Digit${k}`;
  return MA_TU_KEY[k] ?? k;
}

/**
 * TỔ HỢP HỆ ĐIỀU HÀNH GIỮ — gán vào là mất luôn, không phải «gán rồi không chạy».
 *
 * macOS nuốt bốn tổ hợp này trước khi WebView thấy chúng (⌘Q thoát app, ⌘W đóng cửa sổ, ⌘H ẩn,
 * ⌘M thu nhỏ). Lưu một trong bốn cho một hành động là hứa một thứ không bao giờ xảy ra — và với
 * ⌘Q thì tệ hơn hứa suông: người dùng bấm để chạy lệnh và app tắt.
 *
 * KHÔNG liệt ⌘, ở đây: đó là phím của chính app (Trung tâm cấu hình) và nó chạy thật.
 */
const HE_GIU: readonly string[] = ['Mod+KeyQ', 'Mod+KeyW', 'Mod+KeyH', 'Mod+KeyM'];

/**
 * TỔ HỢP NÀY CÓ GÁN ĐƯỢC KHÔNG — trả KHOÁ i18n của câu lý do nếu không, `null` nếu được.
 *
 * Audit Astra §4.7: «chặn/lý giải tổ hợp không hỗ trợ NGAY LÚC GÁN, thay vì lưu rồi im lặng».
 * Hai lớp bị từ chối, và cả hai đều là hỏng THẬT chứ không phải khó chịu:
 *   · hệ điều hành giữ (bảng trên) — bấm ra một việc khác hẳn;
 *   · một dòng `coDinh` đã chiếm (`hopCam`) — hai việc tranh một phím, và dòng cố định thua im
 *     lặng vì bảng điều phối trả lời hành động trước.
 * Trả KHOÁ chứ không phải câu đã dịch: nơi gọi là component, nó có `t()`.
 */
export function phimCam(hop: string, pv: Exclude<PhamVi, 'chung'>): string | null {
  if (HE_GIU.includes(hop)) return 'macOS keeps this combination for itself — the app never sees it.';
  for (const d of dinhNghiaCua(pv)) {
    if (d.hopCam?.includes(hop)) return 'That key already has a fixed job in this workspace.';
  }
  return null;
}

/**
 * Tổ hợp ổn định từ một sự kiện bàn phím.
 *
 * Cùng THỨ TỰ và cùng tên phần với `shortcutChordFromEvent` của Fast Cut (Mod · Alt · Shift · mã)
 * — hai sổ phải sinh ra một chuỗi giống hệt nhau, nếu không thì một tổ hợp Fast Cut lưu ở khoá
 * của nó sẽ không bao giờ khớp khi đọc qua cửa này. Khác đúng MỘT chỗ: đường lùi `maPhim` ở trên.
 */
export function hopPhimTuSuKien(event: KeyboardEvent): string | null {
  if (shortcutChordFromEvent(event) === null) return null; // phím bổ trợ đơn độc — một cửa, một luật
  const parts: string[] = [];
  if (event.metaKey || event.ctrlKey) parts.push('Mod');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  parts.push(maPhim(event));
  return parts.join('+');
}

/** Chuỗi hiển thị của một tổ hợp (⌘ ⇧ ⌥ trên macOS). */
export const nhanHopPhim = formatShortcutChord;

/** Sự kiện Fast Cut bắn khi sổ của NÓ đổi — bảng chung nghe cả hai để tự vẽ lại. */
export const PHIM_TAT_CUT_DOI = SHORTCUTS_CHANGED_EVENT;

/**
 * DÒNG NÀO KHỚP với cú bấm này, trong phạm vi `chung` + `pv`.
 *
 * Trả về `id` của sổ chung (`retouch.undo`, `chung.hub`…). Dòng `coDinh` không bao giờ khớp ở đây
 * — chúng có nhánh riêng đứng trước bảng phím, và để chúng lọt vào đây là hai nơi cùng trả lời
 * một cú bấm.
 */
export function khopPhim(
  event: KeyboardEvent,
  pv: Exclude<PhamVi, 'chung'>,
  dang?: Record<string, readonly string[]>,
): string | null {
  const hop = hopPhimTuSuKien(event);
  if (!hop) return null;
  const bang = dang ?? docPhim(pv);
  for (const d of dinhNghiaCua(pv)) {
    if (d.coDinh) continue;
    if ((bang[d.id] ?? d.macDinh).includes(hop)) return d.id;
  }
  return null;
}
