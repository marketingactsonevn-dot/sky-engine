/**
 * CONTROL CENTER — bảng núm thuật toán, VẼ RA TỪ `GET /tuning`.
 *
 * ============================================================================================
 * BẤT BIẾN SỐ MỘT: KHÔNG MỘT TÊN NÚM NÀO ĐƯỢC VIẾT TRONG FILE NÀY
 * ============================================================================================
 * Backend trả về `{ schema, values }`; `schema` là mảng núm TỰ MÔ TẢ — nhãn, nhóm, đơn vị,
 * lời giải thích, min/max/step, mặc định, kiểu. Thêm một núm ở `retouch/tuning.py` là màn hình
 * này có thêm một hàng mà không sửa một dòng TypeScript nào. Nếu phải sửa file này để thấy núm
 * mới, tức là đã làm sai. Số núm/nhóm tăng liên tục — mọi con số hiện ra phải ĐẾM TỪ DỮ LIỆU.
 *
 * Thứ tự nhóm là thứ tự khai báo = thứ tự pipeline chạy. `groupBy` dưới đây giữ nguyên thứ tự
 * xuất hiện đầu tiên. CẤM sort a-z: đọc từ trên xuống là đọc đúng dòng chảy xử lý ảnh.
 *
 * ============================================================================================
 * VÌ SAO MỌI NHÓM ĐÓNG SẴN
 * ============================================================================================
 * Hàng trăm núm mở hết là một bức tường nhiều màn hình cuộn trong một drawer hẹp. Đóng sẵn biến
 * màn hình này thành MỘT MỤC LỤC, mở ra đúng nhóm đang cần vặn.
 *
 * Trạng thái đóng/mở là `openGroups`, VẮNG MẶT NGHĨA LÀ ĐÓNG: nhóm mới do `tuning.py` đẻ ra tự
 * động đóng mà không cần dòng khởi tạo nào. Bảng có `true` mới là nhóm đang mở.
 *
 * Thân nhóm đóng thì KHÔNG MOUNT (không `display:none`): lúc mở drawer React dựng vài hàng tiêu
 * đề thay vì mọi `KnobRow`, và mỗi lần một núm đổi giá trị chỉ nhóm ĐANG MỞ render lại.
 *
 * CÁI GIÁ CỦA VIỆC ĐÓNG: gập một nhóm là giấu bằng chứng trong đó có núm đã bị vặn khỏi mặc định.
 * Nên mỗi tiêu đề nhóm mang một `Chip` đếm số núm lệch mặc định, HIỆN CẢ KHI ĐÓNG — cùng tiếng
 * với chấm brand 6px ở lề mỗi hàng núm: xanh brand = đã bị vặn.
 *
 * ============================================================================================
 * VÌ SAO NÚT "KHÔI PHỤC MẶC ĐỊNH" LÀ BẮT BUỘC
 * ============================================================================================
 * Một giá trị HỢP LỆ nhưng SAI trong file cấu hình sống (vd. `mls_grid=512`) làm engine chậm
 * gấp bảy mà không gì báo. Không có đường quay về là người dùng phải sửa JSON bằng tay.
 * `DELETE /tuning` xoá file cấu hình và trả lại mặc định của engine.
 *
 * ============================================================================================
 * CÁI BẪY SAU KHI LƯU — `docs/BAY-RETOUCH.md` §I-6
 * ============================================================================================
 * `Session.__init__` chụp tuning MỘT LẦN lúc dựng phiên, nên các phiên preview đang sống vẫn
 * giữ tuning CŨ sau khi lưu. Màn hình này không tự sửa được — nó chỉ gọi `onSaved(values)`, và
 * người gọi phải đổi khoá phiên (nonce 1600 ↔ 1601) rồi yêu cầu preview lại.
 */
import React from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ArrowUpRight,
  Cpu,
  FolderOpen,
  HelpCircle,
  History,
  ImageDown,
  Info,
  Keyboard,
  Package,
  PackageOpen,
  BellOff,
  BellRing,
  RefreshCw,
  RotateCcw,
  ScanFace,
  Sliders,
  SlidersHorizontal,
  Wrench,
  X,
  XCircle,
  Palette,
  SquareTerminal,
  Wand2,
} from 'lucide-react';
import {
  Button, Card, Chip, Disclosure, HubMuc, IconButton, ListRow, PathField, PopoverAnchor, SegmentedControl,
  Slider,
} from './ui';
/* HM-KT-19: hộp «các bản đã lưu» — CÙNG component với mục Preset của Retouch. */
import { LichSuCauHinh } from './LichSuCauHinh';
import { nhanTheoChu } from './ui/capsTracking';
// Config Hub mở thì tiêu điểm phải vào trong nó: Escape + bẫy Tab + trả focus (không để Tab đi ra các
// nút sau lưng scrim).
import { useDialogKeys } from '../cut/hooks/useDialogKeys';
import { cn } from './ui/cn';
import { StorageCard } from './StorageCard';
/* Khối Engine dùng chung + khối Engine riêng của MiniMax. Cái sau tự đi hỏi Rust nên KHÔNG đi qua
   slot — cùng đường với `StorageCard` ngay trên. */
import { EngineBlock } from './EngineBlock';
import { MiniMaxEngineBlock } from './MiniMaxEngineBlock';
/* Kho trọng số của đường «Sinh ảnh» trong tab AI — cùng đường cắm thẳng với
   `StorageCard`/`MiniMaxEngineBlock`: component tự đi hỏi Rust thì không cần vỏ app bơm slot.
   `SdcppMacDinhBlock` là phần «mặc định sinh ảnh» tách riêng cho tab Mặc định. */
import { SdcppKhoBlock, SdcppMacDinhBlock } from './SdcppKhoBlock';
/* Tab đang mở của hub — đặt vào context để ba slot workspace tự chia phần (xem `lib/hubTab.ts`). */
import { HubTabProvider, type HubTab } from '../lib/hubTab';
import {
  daDoiPhim, dinhNghiaCua, docPhim, PHIM_TAT_CUT_DOI, PHIM_TAT_DOI, type PhamVi,
} from '../lib/phimTat/dangKy';
import { moBangPhimTat } from './phimtat/PhimTatToanApp';
/* Bảng dẫn đường cho nhóm không có núm — xem `lib/hubDich.ts`. */
import { MO_AI_KEM, MO_STORAGE, dichCuaNhom, type DichNhom } from '../lib/hubDich';
/* Ba đích THẬT vừa mở ra cho ba nhóm không có núm — xem đầu mỗi file. */
import { MacDinhXuatBlock } from './hub/MacDinhXuatBlock';
import { LuatExifBlock } from './hub/LuatExifBlock';
import { LoKhongAppBlock } from './hub/LoKhongAppBlock';
import { ModelKemTheoBlock } from './hub/ModelKemTheoBlock';
import { MucNhatKyRow } from './hub/MucNhatKyRow';
import { MO_TA_KHO, ModelKhoBlock, type MoTaKho } from './ModelKhoBlock';
import { useKiemBanApp } from '../lib/useKiemBanApp';
import { restartEngine,
  appBuildInfo, bundleLogs, engineLogsInfo, getRegistry, getTuning, openLogsDir, putTuning, resetTuning,
  revertTuning, tuningHistory,
  type EngineLogsInfo, type Registry, type RegistryEngine, type RegistryParam,
  type TuningGroupMeta, type TuningKnob,
} from '../lib/api';
/* Một thang dung lượng cho cả app — xem `lib/formatBytes.ts`. Dòng «cỡ tổng» của nhật ký phải
   đọc ra CÙNG con số Finder in cho file .zip, nên không được tự chia 1024 ở đây. */
import { formatBytes } from '../lib/formatBytes';
/* Cờ «hộp thoại Xuất đang có lô» — khoá nút khởi động lại engine (SH-07). Đọc qua snapshot có
   subscribe để nút tự mở khoá khi lô xong, không phải đóng/mở drawer. */
import { getDialogExportSnapshot, subscribeDialogExport } from '../lib/exportRunState';
import { isJobTerminal } from '../lib/api';
/* Kiểu workspace — CHỈ kiểu, không state: màn hình này vẫn không biết store (xem khối PROPS).
   Nhập từ `lib/types` chứ không từ `Header.tsx` để không kéo một component vào đây vì một union. */
import type { Workspace } from '../lib/types';
import { useStore } from '../store/useStore';
/* NÚT TAY «Kiểm tra bản mới» (SH-10 phần 3). Dải báo trên đầu cửa sổ chỉ hỏi tự động ≤1 lần/ngày
   và im lặng khi mạng lỗi; đây là cửa để người dùng CHỦ ĐỘNG hỏi và được nghe câu trả lời — kể
   cả câu «không hỏi được máy chủ». Chữ đi từ điển chung `lib/i18n.ts`, xem `lib/updates.ts`. */
import { checkUpdate, nhanBanMoi, type UpdateCheck } from '../lib/updates';
import { daTatHoi, datTatHoi, theoDoiSuCo } from '../lib/telemetryRunState';
/* Cấu hình dịch vụ AI ngoài — MỘT nguồn dùng chung với tab AI. Xem khối giải thích ở giữa file. */

/* ================================================================================================
 * SONG NGỮ — người dùng yêu cầu đích danh: "Nội dung trong Control Center cần hỗ trợ cả tiếng
 * Anh và tiếng Việt, có nút chuyển đổi ngôn ngữ."
 *
 * Nội dung núm (label/help) đến từ SCHEMA hai thứ tiếng của engine (`label_en`/`help_en` trong
 * `tuning.py`) — đúng bất biến số một, không một tên núm nào sống trong file này. Ở đây chỉ có
 * chữ của KHUNG: tiêu đề, nút, callout. Lựa chọn ngôn ngữ là của MÁY (localStorage), không phải
 * của ảnh — không đi vào preset, không đi vào store.
 * ============================================================================================== */

/**
 * Ngôn ngữ KHÔNG là state riêng của màn hình này: `lib/i18n.ts` giữ nó (vẫn khoá `localStorage`
 * `retouch.ccLang`). Khoá dịch là CHÍNH CÂU TIẾNG ANH, gọi qua `tr(...)` trong component /
 * `translate(lang, ...)` ngoài component — một câu chỉ sống một nơi.
 */
import { translate, useI18n, type Lang } from '../lib/i18n';
import { ColorPickerPopover } from './ColorPickerPopover';
import { apMau, docMau, ghiMau, hopLe, MAU_GOI_Y, MAU_MAC_DINH, mucTrenNen } from '../lib/mauThuongHieu';

/* Trạng thái nhóm (`g.status`) đến từ DỮ LIỆU sổ đăng ký nên nhãn/tooltip phải tra QUA BIẾN —
 * hai bảng dưới ánh xạ trạng thái → CÂU TIẾNG ANH (khoá từ điển `lib/i18n.ts`). Gate
 * check-i18n-keys không thấy `t(biến)`, nên tám khoá này được khai thẳng trong từ điển kèm chú
 * thích; trạng thái lạ rơi về chính mã trạng thái, đúng hành vi `?? g.status` của bảng cũ. */
const STATUS_LABEL_EN: Record<string, string> = {
  partial: 'PARTIAL', suspended: 'SUSPENDED', pending: 'NOT BUILT', planned: 'PLANNED',
};
const STATUS_TITLE_EN: Record<string, string> = {
  partial: 'Runs, but does not yet cover everything the group name implies',
  suspended: 'Model and code are in place; the call site is switched off on purpose',
  pending: 'No backend yet — the slot is kept so wiring it up is a flip, not a rebuild',
  planned: 'Not built and not certainly needed — one line so nobody has to ask again',
};

/** Nhãn/giải thích của núm theo ngôn ngữ đang chọn — thiếu bản dịch thì rơi về tiếng Việt. */
function knobLabel(knob: TuningKnob, lang: Lang): string {
  return lang === 'en' && knob.label_en ? knob.label_en : knob.label;
}

/* Config Hub là bốn tab, không phải một cột thẻ gập: thân từng mục là section trong MỘT thẻ của tab;
   thứ ít chạm (chú giải màu, dung lượng, chức năng chưa xong, thư mục model) đi `<Disclosure>` —
   primitive chung, không tự vẽ. */

/**
 * MỘT HÀNH ĐỘNG BẢO TRÌ, VẼ THÀNH MỘT HÀNG CÓ TÊN.
 *
 * Icon trần không nhãn là câu đố: `aria-label` chỉ tới trình đọc màn hình, `title` chỉ tới người
 * đã BIẾT phải rê chuột vào đâu. Hàng giữ cả hai thuộc tính (gate tra bằng `aria-label`) và thêm
 * CÁI TÊN hiện ra, cộng một dòng nói nó làm gì.
 *
 * `<button>` bọc `<ListRow>` chứ không phải `<ListRow onClick>`: `ListRow.tsx` từ chối nhận hành
 * vi — một `<div onClick>` không bắt bàn phím là một cái bẫy trợ năng.
 */
function HangBaoTri({
  icon, nhan, phu, duoi, disabled = false, onClick,
}: {
  icon: React.ReactNode;
  /** Tên hiện ra VÀ `aria-label` — một chuỗi, nên nút và menu không thể nói hai đằng. */
  nhan: string;
  /** Một dòng xám nói hành động này làm gì. Cũng là `title` (tooltip) của cả hàng. */
  phu: string;
  /** Ô phải: một chip trạng thái (BẬT/TẮT của lời hỏi báo cáo sự cố). */
  duoi?: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={nhan}
      title={`${nhan} — ${phu}`}
      disabled={disabled}
      onClick={onClick}
      className="block w-full text-left disabled:cursor-not-allowed disabled:opacity-50"
    >
      <ListRow
        icon={<span className="inline-flex text-ink-soft [&>svg]:size-4" aria-hidden="true">{icon}</span>}
        title={nhan}
        subtitle={phu}
        trailing={duoi}
        interactive={!disabled}
      />
    </button>
  );
}

/** Ghi chú của engine theo ngôn ngữ — thiếu bản dịch thì rơi về tiếng Việt, như núm. */
function engineNote(e: RegistryEngine, lang: Lang): string {
  return lang === 'en' && e.note_en ? e.note_en : e.note_vi;
}

/**
 * Dung lượng model, ĐO từ đĩa — hoặc lời cảnh báo khi file không có ở đó.
 *
 * Câu "THIẾU FILE" quan trọng hơn con số: một model khai trong sổ mà vắng mặt sẽ làm chức năng
 * của nó lặng lẽ rơi xuống nhánh dự phòng, và đây là chỗ duy nhất người dùng nhìn ra điều đó.
 */
function modelSize(e: RegistryEngine, lang: Lang): string {
  if (e.present === false) return translate(lang, 'FILE MISSING');
  const mb = (e.bytes ?? 0) / 1e6;
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(mb * 1000)} KB`;
}

function knobHelp(knob: TuningKnob, lang: Lang): string {
  return lang === 'en' && knob.help_en ? knob.help_en : knob.help;
}

/* ================================================================================================
 * PROPS — màn hình này KHÔNG biết gì về store
 *
 * Nó tự nạp `/tuning`, tự lưu, và báo ra ngoài đúng một sự kiện: "giá trị engine vừa đổi".
 * Nhờ vậy nó chạy được cả khi store chưa tồn tại, và khi store có rồi thì chỉ cần nối `onSaved`.
 * ============================================================================================== */

export interface ControlCenterProps {
  open: boolean;
  onClose: () => void;
  /**
   * WORKSPACE ĐANG ĐỨNG — mỗi workspace một Control Center riêng: bấm bánh răng ở Download không
   * được mở ra các nhóm núm của engine ảnh.
   *
   * BẢNG PHÂN LOẠI — mục nào hiện ở workspace nào, tab nào (phân theo «mục này nói về việc gì»):
   *
   * | Mục                                          | Tab            | Retouch | Cut | Download | MiniMax |
   * | -------------------------------------------- | -------------- | :-----: | :-: | :------: | :-----: |
   * | Engine + kho model (slot / EngineBlock / Kho)| Engine & model |    ✓    |  ✓  |    ✓     |    ✓    |
   * | Chức năng chưa hoàn thiện                    | Engine & model |    ✓    |  –  |    –     |    –    |
   * | Lớp phủ khuôn mặt (+ chú giải màu)           | Mặc định       |    ✓    |  –  |    –     |    –    |
   * | Mặc định sinh ảnh (sd.cpp)                   | Mặc định       |    ✓    |  –  |    –     |    –    |
   * | Thư mục xuất · chế độ cắt · clipboard/cookie | Mặc định       |    –    |  ✓  |    ✓     |    ✓    |
   * | Bảng núm engine ảnh (23 nhóm) + ô tìm +      | Nâng cao       |    ✓    |  –  |    –     |    –    |
   * |   mở/đóng hết + HELP + «Khôi phục» + «Lưu»   |                |         |     |          |         |
   * | Cột nhật ký · xoá watermark · dựng highlight | Nâng cao       |    –    |  ✓  |    –     |    –    |
   * | Bảo trì & nhật ký · Giải phóng dung lượng    | Hệ thống       |    ✓    |  ✓  |    ✓     |    ✓    |
   * | Header: ngôn ngữ · đóng · Chân: trạng thái   | (mọi tab)      |    ✓    |  ✓  |    ✓     |    ✓    |
   *
   * «HỆ THỐNG» Ở CẢ BỐN: đĩa là đĩa của cả app (StorageCard đo cả `library/`, `imported/`, thư mục
   * tải của Download), engine Python là engine chung, log/bản mới/ngôn ngữ là chuyện của app.
   *
   * Bảng ĐỐI XỨNG: bốn hàng workspace mỗi hàng đúng một ✓, và phải khớp từng ô với `check:cchub` —
   * gate ấy bơm CẢ BỐN slot vào mọi workspace rồi đọc đúng những tiêu đề hiện ra. Không còn thẻ
   * «dịch vụ AI ngoài» (mọi thứ chạy tại máy — xem đầu `components/panels/AiPanel.tsx`).
   *
   * Vắng mặt = `'retouch'`: người gọi cũ (gate `check:shell` dựng thẳng component này) giữ
   * nguyên trải nghiệm đầy đủ.
   */
  workspace?: Workspace;
  /**
   * IPD của ảnh đang mở, tính bằng PIXEL CỦA ẢNH GỐC (`analysis.ipd`).
   *
   * Đây là thứ biến `0.045 IPD` — một con số trừu tượng — thành `≈ 42 px trên ảnh này`, tức là
   * thành thứ vặn được. Không có ảnh nào mở, hoặc không tìm thấy mặt, thì bỏ trống và dòng phụ
   * biến mất; KHÔNG được đoán một con số thay.
   */
  ipd?: number | null;
  /**
   * Gọi sau mỗi lần lưu / khôi phục thành công, kèm giá trị SERVER TRẢ VỀ (đã kẹp).
   * Người gọi phải: mint phiên preview mới (§4.4) rồi `requestPreview({ kind: 'tuning' })`.
   */
  onSaved?: (values: Record<string, number | number[]>) => void;
  /**
   * Cụm điều khiển LỚP PHỦ KHUÔN MẶT — người dùng yêu cầu chuyển nó từ tab Reshape vào đây
   * ("Phần Overlay và Overlay Key… cần được chuyển sang Control Center"). Là SLOT chứ không
   * phải import trực tiếp: màn hình này không biết store, và cụm overlay thì phải biết. Vỏ app
   * bơm `<OverlayControls/>` + chú giải vào; không truyền thì section không render.
   */
  overlaySlot?: React.ReactNode;
  /* Không có slot chú giải màu riêng: mỗi hàng công tắc lớp phủ TỰ mang ô mẫu màu của nó
     (`OverlayControls`) — hai nửa của một câu hỏi về làm một. */
  /**
   * MỤC «WORKSPACE CUT» — thiết lập của workspace cắt video: thư mục xuất, chế độ cắt, luật CSV, tình
   * trạng FFmpeg. Màn hình này không biết store (càng không biết store CUT), nên vỏ app bơm
   * `<CutSettingsSection/>` vào. Không truyền thì thẻ không render.
   */
  cutSlot?: React.ReactNode;
  /* Không có prop «thẻ workspace mở sẵn»: nội dung là section thường trực trong tab, không gập.
     Luật hiện hành: `LUAT-GIAO-DIEN-WS.md` §Q10. */
  /**
   * MỤC «WORKSPACE DOWNLOAD» — thiết lập của workspace tải video: công tắc gợi ý clipboard, cập nhật
   * yt-dlp. Vỏ app bơm `<DownloadSettingsSection/>` vào, màn hình này không biết store Download.
   */
  downloadSlot?: React.ReactNode;
  /**
   * MỤC «WORKSPACE MINIMAX» — ENGINE_CONFIG_HUB riêng của MiniMax (Models + Settings), bơm vào bằng
   * `<MiniMaxSettingsSection/>`. Chúng là THIẾT LẬP (gói model ở đâu, video ghi ra đâu) chứ không
   * phải việc-đang-làm, nên sống ở đây; cột phải của MiniMax còn đúng preview + lịch sử.
   * Màn hình này không biết store MiniMax tồn tại.
   */
  minimaxSlot?: React.ReactNode;
  /**
   * NÚT «KHỞI ĐỘNG LẠI ENGINE» — cho ca «đã cập nhật app nhưng engine còn chạy mã cũ» (engine không
   * hot-reload, luật §C-1; chip đỏ ngoài Header chỉ hiện khi engine CHẾT hẳn). Gọi SAU khi engine dậy
   * lại: vỏ app checkHealth + lật previewNonce để khung dựng lại trên phiên mới.
   */
  onEngineRestarted?: () => void;
}

/* ================================================================================================
 * HAI HELPER TRÌNH BÀY, CỐ Ý ĐỂ CỤC BỘ
 *
 * `Callout` và `ProgressBar`/`Field` của FastCut chưa được port sang `components/ui/`. Chúng chưa
 * được port vì chưa màn hình nào cần, và một primitive nằm không là một ý kiến thứ hai về hình
 * dạng của một hàng, chờ để cãi nhau với ý kiến thật. Ở đây chỉ cần `Callout`, nên nó sống cục
 * bộ trong file này — KHÔNG có màu, cỡ chữ hay bo góc nào tự chế: tất cả là token.
 *
 * Khi có màn hình thứ hai cần nó, port `ui/Callout.tsx` từ FastCut nguyên văn và xoá cái này.
 * ============================================================================================== */

type CalloutTone = 'neutral' | 'warn' | 'error';

/**
 * MỖI TRẠNG THÁI MỘT GLYPH RIÊNG — màu sắc không bao giờ là thông tin duy nhất.
 * Người mù màu, màn hình chỉnh sai, ảnh chụp màn hình đen trắng: cái nào cũng đủ để một callout
 * chỉ khác nhau ở sắc độ trở thành ba callout giống hệt nhau.
 */
const CALLOUT_TONES: Record<CalloutTone, { box: string; glyph: React.ReactNode }> = {
  neutral: { box: 'bg-sunken text-ink-soft', glyph: <Info /> },
  warn: { box: 'bg-warn-tint text-warn-ink', glyph: <AlertTriangle /> },
  error: { box: 'bg-danger-tint text-danger', glyph: <XCircle /> },
};

function Callout({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: CalloutTone;
  children: React.ReactNode;
  className?: string;
}) {
  const spec = CALLOUT_TONES[tone];
  // Callout KHÔNG BAO GIỜ có viền — nền tint đã là ranh giới. Xem §4.3.
  return (
    <div className={cn('flex gap-2 rounded-control p-3', spec.box, className)}>
      <span className="mt-0.5 inline-flex shrink-0 [&>svg]:size-4" aria-hidden="true">
        {spec.glyph}
      </span>
      <div className="min-w-0 text-caption">{children}</div>
    </div>
  );
}

/**
 * Ô nhập số cho núm `kind: "list"`.
 *
 * `Field` chưa được port, và một ô nhập KHÔNG phải là một nút hay một slider mới — nó là một
 * `<input>` mang đúng các token của hệ: chiều cao control, bo `--r-ctrl`, hairline, chữ mono.
 */
const NUMBER_INPUT =
  'h-control-md w-full min-w-0 rounded-control border border-hairline bg-surface px-2 ' +
  'text-mono text-ink outline-none focus:border-brand-line';

/* ================================================================================================
 * ĐỌC MỘT NÚM
 * ============================================================================================== */

/** Số chữ số thập phân suy ra từ `step`: step 0.001 → 3 chữ số, step 1 → 0. */
function decimalsOf(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 0;
  const text = String(step);
  if (text.includes('e') || text.includes('E')) return 6; // step ghi kiểu mũ — hiếm, nhưng đừng vỡ
  const dot = text.indexOf('.');
  return dot === -1 ? 0 : text.length - dot - 1;
}

/**
 * Hậu tố đơn vị.
 *
 * `×` và `°` DÍNH vào con số (`1.9×`, `12°`); mọi đơn vị khác cách một khoảng trắng (`192 px`).
 * `ipd` viết hoa thành `IPD` vì nó là một từ viết tắt, không phải một chữ. Mọi đơn vị lạ —
 * schema hiện có `đốm/ipd²` — đi qua đường chung, vì bảng này KHÔNG được là danh sách đóng:
 * đơn vị là dữ liệu từ engine, không phải hằng số của UI.
 */
const TIGHT_UNITS = new Set(['×', '°', '%']);

function unitSuffix(unit: string): string {
  if (!unit) return '';
  const label = unit === 'ipd' ? 'IPD' : unit;
  return TIGHT_UNITS.has(label) ? label : ` ${label}`;
}

function readValue(knob: TuningKnob, values: Record<string, number | number[]>): number | number[] {
  const current = values[knob.key];
  return current === undefined ? knob.default : current;
}

/** So sánh có dung sai — giá trị đi vòng qua JSON và qua `float` của Python. */
function sameNumber(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}

function sameValue(a: number | number[], b: number | number[]): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => sameNumber(v, b[i]!));
  }
  if (Array.isArray(a) || Array.isArray(b)) return false;
  return sameNumber(a, b);
}

/** Gom theo `group`, GIỮ NGUYÊN thứ tự xuất hiện đầu tiên = thứ tự pipeline. Cấm sort. */
/**
 * MỘT NHÓM TRÊN MÀN HÌNH — hình dạng chung cho CẢ HAI nguồn bố cục.
 *
 * Có hai nguồn vì phải có: sổ đăng ký (`/registry`) là bố cục thật của Trung tâm cấu hình, còn
 * cách gom theo `knob.group` là ĐƯỜNG LUI khi engine chưa có endpoint ấy. Hai nhánh cùng đổ ra
 * một kiểu dữ liệu nên phần vẽ bên dưới chỉ có MỘT bản — nếu để hai bản, bản đường-lui sẽ mục
 * dần vì không ai chạy nó hằng ngày, rồi hỏng đúng lúc cần nhất.
 */
interface HubGroup {
  /** Khoá đóng/mở và `aria-controls`. Là `id` của sổ, hoặc tên nhóm cũ khi đi đường lui. */
  id: string;
  title: string;
  /** Nhóm này làm gì — chỉ có khi đi theo sổ. Rỗng thì phần mô tả không được vẽ. */
  desc: string;
  status: string;
  engines: RegistryEngine[];
  knobs: TuningKnob[];
  /** Tên các nhóm núm cũ gộp vào đây (Chỉnh da gom 8). Dùng làm mục con khi nhiều hơn một. */
  subgroups: string[];
  /** Mục sổ đăng ký của từng núm, tra theo `key`. Rỗng khi đi đường lui (không có sổ). */
  specs: Record<string, RegistryParam>;
}

/** Đường lui: gom theo `knob.group` như Control Center vẫn làm từ đầu. */
function groupKnobs(schema: TuningKnob[], meta: Record<string, TuningGroupMeta> | null,
                    lang: Lang): HubGroup[] {
  const buckets = new Map<string, TuningKnob[]>();
  for (const knob of schema) {
    const bucket = buckets.get(knob.group);
    if (bucket) bucket.push(knob);
    else buckets.set(knob.group, [knob]);
  }
  return [...buckets.entries()].map(([group, knobs]) => ({
    id: group,
    title: lang === 'en' ? (meta?.[group]?.en ?? group) : group,
    desc: '',
    status: '',
    engines: [],
    knobs,
    subgroups: [],
    specs: {},
  }));
}

/**
 * Bố cục thật: 23 nhóm của sổ đăng ký, mỗi nhóm nhặt núm của mình ra khỏi bảng núm.
 *
 * GHÉP BẰNG `key`, KHÔNG CHÉP SỐ. Dải, bước, mặc định, nhãn, câu trợ giúp đều lấy từ `/tuning`;
 * sổ chỉ nói núm nào thuộc nhóm nào. Một con số nằm ở hai endpoint là hai con số sẽ lệch nhau
 * vào ngày ai đó sửa một bên.
 *
 * Nhóm KHÔNG có núm nào vẫn hiện — đó là điểm chính của cả màn hình này. "Nâng độ phân giải:
 * chưa có" là một câu trả lời; một danh sách im lặng bỏ qua nó thì để người dùng tự đoán.
 */
function groupByRegistry(schema: TuningKnob[], registry: Registry, lang: Lang): HubGroup[] {
  const byKey = new Map(schema.map((k) => [k.key, k]));
  return registry.groups.map((g) => ({
    id: g.id,
    title: lang === 'en' ? g.title_en : g.title_vi,
    desc: lang === 'en' ? g.desc_en : g.desc_vi,
    status: g.status,
    engines: g.engines,
    /* Chỉ núm `source === 'tuning'` mới có hàng kéo được. Núm còn nằm ở hằng số hay đang chờ nối
       thì sổ có khai, nhưng không vẽ một hàng chết. */
    knobs: g.params.map((p) => byKey.get(p.key)).filter((k): k is TuningKnob => !!k),
    subgroups: g.subgroups,
    specs: Object.fromEntries(g.params.map((p) => [p.key, p])),
  }));
}

/** Nhóm có khớp từ khoá tìm kiếm không — soi cả tên nhóm, mô tả, tên engine và từng núm. */
function matchesQuery(group: HubGroup, q: string): boolean {
  if (!q) return true;
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  /* Gộp mọi thứ đọc được của nhóm rồi tìm một lần. Tìm cả tiếng Anh lẫn tiếng Việt bất kể
     giao diện đang ở ngôn ngữ nào: người dùng gõ "blemish" trên bản tiếng Việt vẫn phải ra. */
  const hay = [
    group.id, group.title, group.desc,
    ...group.engines.flatMap((e) => [e.name, e.module, e.license, e.note_vi, e.note_en]),
    ...group.knobs.flatMap((k) => [k.key, k.label, k.label_en ?? '', k.help, k.help_en ?? '']),
  ].join(' ').toLowerCase();
  return hay.includes(needle);
}

/**
 * Khoá đóng/mở của các khối gập KHÔNG PHẢI nhóm núm — dùng chung `openGroups` với các nhóm, để
 * «mở hết / đóng hết» điều khiển được cả chúng. Tiền tố `@` để không bao giờ đụng tên một `id` nhóm
 * thật đến từ engine.
 */
/** «Giải phóng dung lượng» — xem `StorageCard.tsx`. ĐÓNG SẴN là điều kiện an toàn: thân đóng thì
 *  không mount, nên lượt quét đĩa chỉ chạy khi người dùng thật sự mở nó ra. */
const STORAGE_ID = MO_STORAGE;
/** Khối «Chức năng chưa hoàn thiện» của Retouch — đọc sổ đăng ký, đóng sẵn. */
const CHUA_XONG_ID = '@chua-xong';
/** «Model đóng kèm bản cài» — các file trong `.app`, chỉ đọc. Đóng sẵn. */
const AI_KEM_ID = MO_AI_KEM;
/** «Cấu hình ở nơi khác» — bảng dẫn đường cho nhóm không có núm. Đóng sẵn. */
const DAN_DUONG_ID = '@dan-duong';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   BỐN TAB — MỘT KIẾN TRÚC THÔNG TIN CHO CẢ BỐN HUB
   ══════════════════════════════════════════════════════════════════════════════════════════
   Cùng một thứ (engine, model, thư mục, bảo trì) phải nằm ở CÙNG một chỗ ở mọi workspace.
   Bốn tab, cùng thứ tự ở mọi workspace; workspace không có phần nào thì bỏ tab:
     · Engine & model — trạng thái engine · thẻ model (tải/xoá/dời) · thư mục model · chức năng
       chưa xong · chi tiết kỹ thuật. Trả lời «máy này chạy bằng gì, thiếu gì».
     · Mặc định       — thiết lập hành vi khi làm việc: thư mục xuất, chế độ cắt, clipboard/cookie,
       lớp phủ khuôn mặt, mặc định sinh ảnh. Trả lời «app cư xử thế nào».
     · Nâng cao       — thứ ít chạm và nhiều ô: Retouch = bảng núm engine (23 nhóm + ô tìm);
       Fast Cut = cột nhật ký · xoá watermark · dựng highlight. Download/MiniMax không có ⇒ bỏ tab.
     · Hệ thống       — cấp APP, có mặt ở cả bốn: bảo trì & nhật ký · giải phóng dung lượng.
   Trong tab chỉ hai cấp: mục → hàng. Không hộp lồng hộp lồng hộp. Tab đứng TRÊN chứ không cột
   bên trái vì drawer hẹp (xem chỗ vẽ thanh). */
const NHAN_TAB: Record<HubTab, string> = {
  engine: 'Engine & model',
  macdinh: 'Defaults',
  nangcao: 'Advanced',
  hethong: 'System',
};
/** Tên câu thường + wordmark của workspace — lên phụ đề header thay cho thẻ workspace đã bỏ. */
const TEN_WORKSPACE: Record<Workspace, string> = {
  retouch: 'Retouch', cut: 'Fast Cut', download: 'Download', minimax: 'MiniMax',
};
const WORDMARK: Record<Workspace, string> = {
  retouch: 'RETOUCH::ENGINE', cut: 'FASTCUT::ENGINE', download: 'DOWNLOAD::ENGINE', minimax: 'MINIMAX::ENGINE',
};
/** Workspace nào có phần «Nâng cao» — Retouch (bảng núm) và Fast Cut (ba khối gập). */
const CO_NANG_CAO: Record<Workspace, boolean> = { retouch: true, cut: true, download: false, minimax: false };

/**
 * CÁC KHO TRỌNG SỐ CỦA RETOUCH, THÀNH DỮ LIỆU — số đếm ở đầu mục đọc từ mảng này, không gõ tay.
 *
 * `nhom` là neo `data-hub-nhom` cho bảng dẫn đường của tab Nâng cao (`lib/hubDich.ts`); chỉ hai
 * kho có, và `check:cchub` mục 4 canh cho hai cái tên ấy còn sống. Kho ONNX dùng chung
 * `ModelKhoBlock` theo dòng mô tả của chúng (`MO_TA_KHO`); kho sinh ảnh giữ thẻ riêng.
 *
 * Thứ tự là thứ tự đọc, không phải a-z: sinh ảnh và phóng to đứng trước vì chúng là hai kho người
 * dùng chạm nhiều nhất; Grounding DINO đứng ngay sau YOLOX vì nó là nửa còn lại của cùng một việc.
 */
const KHO_MODEL: ({ id: string; nhom?: string } & ({ Khoi: React.ComponentType } | { moTa: MoTaKho }))[] = [
  { id: 'sdcpp', nhom: 'future_engines', Khoi: SdcppKhoBlock },
  { id: 'esrgan', nhom: 'upscaler', moTa: MO_TA_KHO.esrgan },
  { id: 'yolox', moTa: MO_TA_KHO.yolox },
  { id: 'gdino', moTa: MO_TA_KHO.gdino },
  { id: 'sam', moTa: MO_TA_KHO.sam },
  { id: 'depth', moTa: MO_TA_KHO.depth },
  { id: 'facerestore', moTa: MO_TA_KHO.facerestore },
];

/** Soi `__TAURI_INTERNALS__`, không try/catch quanh import — chú thích `api.ts`. */
function coVoNative(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Số khối skeleton trong lúc chờ `/tuning` — cao 88px. */
const SKELETON_BLOCKS = 10;

/** Debounce lưu. Đủ dài để một lần kéo slider là MỘT lần ghi file, đủ ngắn để không ai chờ. */
const SAVE_DEBOUNCE_MS = 600;

type SaveState = 'clean' | 'dirty' | 'saving' | 'saved' | 'error';

/* ================================================================================================
 * MÀN HÌNH
 * ============================================================================================== */

export function ControlCenter({ open, onClose, workspace = 'retouch', ipd, onSaved, overlaySlot,
                                cutSlot, downloadSlot, minimaxSlot,
                                onEngineRestarted }: ControlCenterProps) {
  /* ── LỌC THEO WORKSPACE — xem BẢNG PHÂN LOẠI ở khối PROPS ───────────────────────────────────
     Bốn cờ này là TOÀN BỘ luật lọc; không có `if (workspace === ...)` nào rải trong JSX bên
     dưới. Mỗi mục hỏi đúng một cờ, nên thêm workspace thứ năm ngày mai là sửa bốn dòng này chứ
     không phải đi soát cả màn hình.

     `hienNum` gánh CẢ CỤM engine ảnh: 23 nhóm núm, ô tìm (nó chỉ lọc nhóm núm), ba nút mở/đóng
     hết + HELP (chúng chỉ điều khiển nhóm núm), và cặp «Khôi phục mặc định» / «Lưu» ở chân
     (chúng ghi đúng file tuning ấy). Để một nút ở lại trong khi thứ nó điều khiển đã biến mất
     là để lại một nút bấm không làm gì — dưới mắt người dùng đó là một nút hỏng. */
  const laRetouch = workspace === 'retouch';
  const hienNum = laRetouch;
  /* Slot của workspace nào thì chỉ hiện ở workspace đó. Lọc Ở ĐÂY chứ không chỉ trông vào việc
     `App.tsx` bơm đúng slot — hai lớp, vì một lớp dễ quên khi thêm workspace. */
  const coOverlay = laRetouch && !!overlaySlot;
  /* ĐỐI XỨNG BỐN CHIỀU: bốn dòng dưới đây đi CÙNG MỘT KHUÔN — `workspace === 'x' && !!xSlot` —
     không ngoại lệ nào (kể cả Retouch). */
  const coCut = workspace === 'cut' && !!cutSlot;
  const coDownload = workspace === 'download' && !!downloadSlot;
  const coMiniMax = workspace === 'minimax' && !!minimaxSlot;
  const [schema, setSchema] = React.useState<TuningKnob[] | null>(null);
  const [values, setValues] = React.useState<Record<string, number | number[]>>({});
  const [groupsMeta, setGroupsMeta] = React.useState<Record<string, TuningGroupMeta> | null>(null);
  /**
   * Sổ đăng ký engine. `null` = engine chưa có `/registry` (bản cũ) → màn hình đi ĐƯỜNG LUI,
   * gom theo nhóm núm. Không phải lỗi, và cố ý không báo lỗi: engine cũ vẫn phải vặn được núm.
   */
  const [registry, setRegistry] = React.useState<Registry | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  /** Ô tìm kiếm — lọc cả nhóm, engine lẫn từng núm, không phân biệt ngôn ngữ đang hiện. */
  const [query, setQuery] = React.useState('');
  /* TAB ĐANG MỞ. Mặc định «Engine & model» ở cả bốn hub (câu đầu tiên khi mở: «engine nào, bản nào,
     model đủ chưa»). Component mount suốt phiên (đóng = `return null`), nên tab đứng nguyên qua các
     lượt đóng/mở drawer. Kẹp về tab đầu nếu workspace không có tab ấy (phòng thủ). */
  const [tab, setTab] = React.useState<HubTab>('engine');
  /* Màu giao diện: đọc một lần lúc mở drawer; `apMau` mới là thứ đổi màn hình. */
  const [mauUi, setMauUi] = React.useState<string>(() => docMau());

  /* SỐ LIỆU CỦA MỤC «PHÍM TẮT» — đọc lại mỗi lần hub MỞ và mỗi lần một sổ phím đổi, không đọc
     localStorage ở mỗi lượt render. `workspace` vào deps vì con số là của workspace đang đứng:
     Fast Cut có ~34 dòng, MiniMax có 15. */
  const [soPhim, setSoPhim] = React.useState({ tong: 0, daDoi: 0 });
  React.useEffect(() => {
    const dem = (): void => {
      const pv = workspace as Exclude<PhamVi, 'chung'>;
      const ds = dinhNghiaCua(pv);
      const bang = docPhim(pv);
      setSoPhim({ tong: ds.length, daDoi: ds.filter((d) => !d.coDinh && daDoiPhim(d, bang)).length });
    };
    dem();
    window.addEventListener(PHIM_TAT_DOI, dem);
    window.addEventListener(PHIM_TAT_CUT_DOI, dem);
    return () => {
      window.removeEventListener(PHIM_TAT_DOI, dem);
      window.removeEventListener(PHIM_TAT_CUT_DOI, dem);
    };
  }, [workspace, open]);
  /** Một đường duy nhất cho cả ba cách đổi màu (ô gợi ý · bảng màu hệ · nút về mặc định). */
  const doiMau = (hex: string): void => {
    if (!hopLe(hex)) return;
    ghiMau(hex);
    setMauUi(hex);
    apMau(hex);
  };
  const dsTab = React.useMemo<HubTab[]>(
    () => (CO_NANG_CAO[workspace] ? ['engine', 'macdinh', 'nangcao', 'hethong'] : ['engine', 'macdinh', 'hethong']),
    [workspace],
  );
  const tabHienTai: HubTab = dsTab.includes(tab) ? tab : 'engine';

  /* Ngôn ngữ của KHUNG + của schema hai thứ tiếng — lấy từ state TOÀN APP. Bấm nút ở đây hay
     bấm nút EN/VI trên header là cùng một công tắc, không có bản sao thứ hai để lệch. */
  const { lang, toggle: toggleLang } = useI18n();
  /* MỌI chữ của khung đi `tr()` → từ điển chung `lib/i18n.ts` (cùng hàm dịch với `useT()`). */
  const tr = (text: string, vars?: Record<string, string | number>) => translate(lang, text, vars);
  /* NHÃN NÚT CHUYỂN NGÔN NGỮ — cố ý KHÔNG đi từ điển: chữ phải ở NGÔN NGỮ ĐÍCH (đang vi thì mời
     bằng tiếng Anh, đang en thì mời bằng tiếng Việt), còn `translate` với lang='en' luôn trả
     nguyên khoá nên không nói nổi «Chuyển sang tiếng Việt». Một ternary là đúng bản chất nút này
     (cùng lẽ với `HeaderViewControls.tsx`). */
  const langLabel = lang === 'vi' ? 'Switch to English' : 'Chuyển sang tiếng Việt';

  const [saveState, setSaveState] = React.useState<SaveState>('clean');
  /* Nút khởi động lại engine — 'idle' | 'busy' | 'ok' | 'fail'. 'ok'/'fail' tự về idle sau vài
     giây: một dòng trạng thái ở chân drawer, không phải một hộp thoại nữa phải bấm tắt. */
  const [restartState, setRestartState] = React.useState<'idle' | 'busy' | 'ok' | 'fail' | 'export-busy'>('idle');
  /* ĐANG XUẤT LÔ → KHOÁ NÚT KHỞI ĐỘNG LẠI. Hai đường xuất, hai cờ: `s.job` (⌘E) và snapshot của hộp
     thoại Xuất (kể cả khi hộp đã «Hide»). Selector trả boolean — luật giá-trị-nguyên-thuỷ. Rust cũng
     tự chặn (`Err("busy")`) — nút khoá là lớp một, Rust là lớp hai. */
  const storeJobRunning = useStore((s) => s.job !== null && !isJobTerminal(s.job.state));
  /* ── Khối «Engine» của workspace Retouch ────────────────────────────────────────────────────
     PHIÊN BẢN ĐỌC TỪ NGUỒN THẬT: `/health` của engine Python đang chạy, không phải `__APP_VERSION__`
     của vỏ app — hai số ấy CÓ THỂ lệch (bản cài mới, engine cũ còn trong RAM → nút khởi động lại),
     và đó là ca cần thấy nhất. Selector trả GIÁ TRỊ NGUYÊN THUỶ — luật §I-bis-3. */
  const engineVersion = useStore((s) => s.health?.version ?? null);
  const engineApiVersion = useStore((s) => s.health?.apiVersion ?? null);
  const engineHealthState = useStore((s) => s.healthState);
  /* HM-KT-21: khối «Xuất lô không mở app» chỉ vẽ khi engine có lệnh (`loKhongApp`) — luật ⑥ §Q10. */
  const coLoKhongApp = useStore((s) => (s.health?.features ?? []).includes('loKhongApp'));
  /* Lượt «kiểm bản app mới» của khối Engine — CÙNG hook mà Cut và MiniMax dùng, tức cùng một
     lệnh `check_update`. Khác `updateState` ở chân drawer chỗ nào: chỗ kia là nút hỗ trợ chung
     của cả app và trả lời bằng bốn câu «tình trạng app»; chỗ này đứng trong khối Engine và trả
     lời câu «engine này cập nhật bằng đường nào». Hai câu hỏi, một cơ chế — không có lượt hỏi
     mạng thứ hai nào được sinh ra. */
  const kiemBanApp = useKiemBanApp();
  const dialogRunning = React.useSyncExternalStore(subscribeDialogExport, () => {
    const p = getDialogExportSnapshot();
    return p !== null && !isJobTerminal(p.state as Parameters<typeof isJobTerminal>[0]);
  });
  const exportRunning = storeJobRunning || dialogRunning;
  /* Lời hỏi báo cáo sự cố đang bật hay tắt (mục 15) — nguồn sự thật là localStorage, đọc qua sổ
     `telemetryRunState` để dải báo và nút này không giữ hai bản. Giá trị NGUYÊN THUỶ (boolean),
     đúng luật selector của dự án. */
  const tatHoiSuCo = React.useSyncExternalStore(theoDoiSuCo, daTatHoi);
  /* Gom log (SH-11): 'idle' | 'busy' | {ok: path} | {fail: msg} — một dòng trạng thái ở chân drawer. */
  const [logState, setLogState] = React.useState<'idle' | 'busy' | { ok: string } | { fail: string }>('idle');
  /* NHẬT KÝ ENGINE — thư mục + tổng cỡ do Rust nói (không nướng chết một đường dẫn macOS), để hai nút
     log ngay dưới trỏ vào chỗ thật và trả lời «gói này to bao nhiêu, gửi qua chat được không». */
  const [logInfo, setLogInfo] = React.useState<EngineLogsInfo | null>(null);
  /* Kiểm bản mới bấm tay (SH-10 phần 3): 'idle' | 'busy' | kết quả của Rust | {fail}. Kết quả
     nguyên vẹn chứ không rút thành một chuỗi — bốn `state` của Rust cho bốn câu khác nhau. */
  const [updateState, setUpdateState] =
    React.useState<'idle' | 'busy' | UpdateCheck | { fail: string }>('idle');
  /* Dấu build của vỏ app (SH-10) — hiện cạnh các nút hỗ trợ, là thứ support hỏi đầu tiên. */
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
  const [saveError, setSaveError] = React.useState<string | null>(null);
  /** Những núm SERVER ĐÃ KẸP ở lần lưu gần nhất — người dùng phải thấy, không được nuốt. */
  const [clamped, setClamped] = React.useState<TuningKnob[]>([]);

  const [openHelp, setOpenHelp] = React.useState<Record<string, boolean>>({});
  const [showAllHelp, setShowAllHelp] = React.useState(false);
  /**
   * Nhóm nào đang MỞ. Vắng mặt = đóng, nên `{}` là "đóng hết" và cũng là trạng thái ban đầu.
   * Khoá là tên nhóm lấy thẳng từ schema — không có hằng số tên nhóm nào trong file này.
   */
  const [openGroups, setOpenGroups] = React.useState<Record<string, boolean>>({});
  /* Không khai «mở sẵn»: lớp phủ khuôn mặt và Bảo trì & nhật ký là section THƯỜNG TRỰC trong tab;
     ba khối `<Disclosure>` còn lại (chú giải màu · dung lượng · chức năng chưa xong) đóng sẵn = vắng
     mặt trong bảng. */
  /* Hàng cho thẻ «Chức năng chưa hoàn thiện»: nhóm chưa active + engine chưa chạy, lấy từ sổ. */
  const chuaXong = React.useMemo(() => {
    /* Sổ có thể là `{}` (engine cũ / gate mock) — không có `groups` thì không có gì để kê. */
    if (!registry || !Array.isArray(registry.groups)) return [];
    const rows: { key: string; ten: string; status: string; lyDo: string; noi: string }[] = [];
    for (const g of registry.groups) {
      const tenNhom = lang === 'en' ? g.title_en : g.title_vi;
      if (g.status && g.status !== 'active') {
        rows.push({ key: `g:${g.id}`, ten: tenNhom, status: g.status, lyDo: lang === 'en' ? g.desc_en : g.desc_vi, noi: tenNhom });
      }
      for (const e of g.engines ?? []) {
        if (e.status === 'pending' || e.status === 'planned' || e.status === 'partial') {
          rows.push({ key: `e:${g.id}:${e.name}`, ten: e.name, status: e.status, lyDo: engineNote(e, lang), noi: tenNhom });
        }
      }
    }
    return rows;
  }, [registry, lang]);
  /** Nút khôi phục mặc định hỏi lại một lần — nó ghi đè toàn bộ cấu hình engine. */
  const [confirmReset, setConfirmReset] = React.useState(false);
  /** HM-KT-19 — hộp «các bản đã lưu» của bảng núm đang mở. */
  const [moLichSu, setMoLichSu] = React.useState(false);
  const [closeGuard, setCloseGuard] = React.useState(false);
  /** Đọc được từ trong `save()` mà không phải đưa `closeGuard` vào deps của nó. */
  const closeGuardRef = React.useRef(closeGuard);
  closeGuardRef.current = closeGuard;

  /* Giá trị mới nhất, đọc được từ trong `setTimeout` mà không phải đưa vào deps. */
  const valuesRef = React.useRef(values);
  valuesRef.current = values;
  const schemaRef = React.useRef(schema);
  schemaRef.current = schema;
  const saveTimer = React.useRef<number | null>(null);
  const liveRef = React.useRef(true);

  React.useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
      if (saveTimer.current !== null) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
        /*
         * XẢ NỐT LẦN LƯU ĐANG CHỜ.
         *
         * Người dùng vặn một núm rồi đóng drawer trong vòng 600 ms là chuyện thường. Nếu người
         * gọi unmount component thay vì chỉ tắt `open`, hẹn giờ debounce chết theo và thay đổi
         * bốc hơi — im lặng, đúng kiểu lỗi mà cả màn hình này sinh ra để tránh. Gửi luôn, không
         * chờ: không còn ai để cập nhật state, nhưng file cấu hình phải đúng.
         */
        void putTuning(valuesRef.current).catch(() => {
          /* Không còn màn hình nào để báo. Lần mở sau đọc lại từ `/tuning` là biết sự thật. */
        });
      }
    };
  }, []);

  /* --- Nạp bảng núm ------------------------------------------------------------------------
   * Nạp khi mở, và chỉ khi chưa có gì. Bảng này là cấu hình của MÁY chứ không của ảnh: nạp lại
   * mỗi lần mở drawer sẽ ném đi thay đổi chưa lưu của người dùng.
   * ---------------------------------------------------------------------------------------- */
  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      /* Sổ đăng ký hỏng KHÔNG được kéo cả màn hình xuống theo: bảng núm mới là thứ người dùng
         cần để làm việc. Nên hai lời hứa chạy song song và chỉ `getTuning` được phép ném —
         `getRegistry` hỏng thì trả `null` và màn hình đi đường lui, im lặng có chủ ý. */
      const [tuning, reg] = await Promise.all([
        getTuning(),
        getRegistry().catch(() => null),
      ]);
      if (!liveRef.current) return;
      setSchema(tuning.schema);
      setValues(tuning.values);
      setGroupsMeta(tuning.groups ?? null);
      setRegistry(reg);
      setSaveState('clean');
      setClamped([]);
    } catch (error: unknown) {
      if (!liveRef.current) return;
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      if (liveRef.current) setLoading(false);
    }
  }, []);

  /* KHÔNG HỎI `/tuning` Ở WORKSPACE KHÔNG VẼ NÚM: engine ảnh có thể đang tắt trong lúc người ta tải
     video, và một callout đỏ «không đọc được bảng núm» ở Download là báo động về thứ họ không dùng. */
  React.useEffect(() => {
    if (open && hienNum && schema === null && !loading && loadError === null) void load();
  }, [open, hienNum, schema, loading, loadError, load]);

  /* --- Lưu ----------------------------------------------------------------------------------
   * PHẢI NHẬN LẠI `values` TỪ SERVER, không giữ giá trị optimistic. `EngineTuning.from_dict`
   * kẹp mọi giá trị vào [lo, hi] và làm tròn `mls_grid` thành int. Giữ giá trị mình gửi đi là
   * UI hiện một đằng, engine chạy một nẻo — và không có gì trên màn hình nói ra điều đó.
   * ---------------------------------------------------------------------------------------- */
  const save = React.useCallback(async () => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const sent = valuesRef.current;
    setSaveState('saving');
    setSaveError(null);
    try {
      const result = await putTuning(sent);
      if (!liveRef.current) return;
      const stored = result.values;

      // Núm nào server trả về khác giá trị gửi đi = đã bị kẹp. Liệt kê ra, đừng chỉ đổi số.
      const table = schemaRef.current ?? [];
      const bent = table.filter((knob) => {
        const before = sent[knob.key];
        const after = stored[knob.key];
        return before !== undefined && after !== undefined && !sameValue(before, after);
      });

      setValues(stored);
      setClamped(bent);
      setSaveState('saved');
      onSaved?.(stored);

      /*
       * MỞ BUNG NHÓM CHỨA NÚM VỪA BỊ KẸP.
       *
       * Callout dưới chân drawer nêu tên núm, nhưng nếu nhóm của nó đang gập thì người dùng đọc
       * xong không biết tìm nó ở đâu, và giá trị họ gõ vào đã bị đổi ngay dưới lớp gập ấy. Mở
       * sẵn ra là cách duy nhất để lời cảnh báo trỏ tới được một thứ nhìn thấy được.
       */
      if (bent.length > 0) {
        setOpenGroups((previous) => {
          const next = { ...previous };
          for (const knob of bent) next[knob.group] = true;
          return next;
        });
      }

      /*
       * Người dùng đã bấm đóng và chỉ bị chặn lại vì còn thay đổi chưa ghi. Ghi xong rồi thì
       * lý do chặn không còn: đóng luôn, đừng bắt bấm đóng lần thứ hai cho một việc họ đã yêu
       * cầu. Trừ khi server vừa kẹp giá trị — lúc đó phải cho họ ĐỌC được cảnh báo đã.
       */
      if (closeGuardRef.current) {
        setCloseGuard(false);
        if (bent.length === 0) onClose();
      }
    } catch (error: unknown) {
      if (!liveRef.current) return;
      setSaveError(error instanceof Error ? error.message : String(error));
      setSaveState('error');
    }
  }, [onSaved, onClose]);

  const doRestartEngine = React.useCallback(async () => {
    setRestartState('busy');
    const r = await restartEngine();
    const up = r === 'up';
    setRestartState(r === 'busy' ? 'export-busy' : up ? 'ok' : 'fail');
    if (up) {
      // Engine MỚI: schema/registry/tuning phải đọc lại từ nó (bản mới có thể thêm núm),
      // và vỏ app cần biết để checkHealth + dựng lại preview trên phiên mới.
      // Chỉ đọc lại khi màn hình này ĐANG vẽ núm — cùng lẽ với effect nạp ở trên.
      if (hienNum) void load();
      onEngineRestarted?.();
    }
    window.setTimeout(() => setRestartState('idle'), up ? 4000 : 8000);
  }, [hienNum, load, onEngineRestarted]);

  /* Lượt hỏi bản mới BẤM TAY (SH-10 phần 3). Khác lượt tự động ở hai điểm, cả hai đều cố ý:
       · KHÔNG bị nhịp 20 h chặn — người dùng vừa bấm thì phải hỏi thật.
       · CÓ LỜI ở mọi ngã, kể cả lỗi mạng và ca «chưa cấu hình URL». Im lặng ở đây là một nút
         bấm xong không thấy gì xảy ra, tức là một nút hỏng dưới mắt người dùng. */
  const doCheckUpdate = React.useCallback(async () => {
    setUpdateState('busy');
    try {
      const kq = await checkUpdate();
      /* `null` = bản trình duyệt (vite 5174), không có Tauri. Nói đúng như thế bằng nhánh
         «chưa cấu hình» thay vì bịa một câu thứ hai cho một ca chỉ dev gặp. */
      setUpdateState(kq ?? { state: 'off', currentVersion: '', currentBuild: '', latest: null });
    } catch (error) {
      setUpdateState({ fail: error instanceof Error ? error.message : String(error) });
    }
    window.setTimeout(() => setUpdateState('idle'), 12000);
  }, []);

  /* Đọc lại thư mục + cỡ log. Gọi lúc mở drawer VÀ sau mỗi lần gom: gom xong thì cỡ không đổi,
     nhưng một lần khởi động lại engine ở hàng trên thì đổi — và con số cũ nằm đó là nói dối. */
  const doDocLogInfo = React.useCallback(() => {
    void engineLogsInfo().then((tin) => setLogInfo(tin));
  }, []);
  React.useEffect(() => {
    doDocLogInfo();
  }, [doDocLogInfo]);

  const doBundleLogs = React.useCallback(async () => {
    setLogState('busy');
    try {
      setLogState({ ok: await bundleLogs() });
    } catch (error) {
      setLogState({ fail: error instanceof Error ? error.message : String(error) });
    }
    doDocLogInfo();
    window.setTimeout(() => setLogState('idle'), 12000);
  }, [doDocLogInfo]);

  /** Ghi giá trị cục bộ rồi hẹn giờ lưu. Kéo slider 55 bước = MỘT lần ghi file. */
  const writeValue = React.useCallback(
    (key: string, value: number | number[]) => {
      setValues((previous) => ({ ...previous, [key]: value }));
      setSaveState('dirty');
      setClamped([]);
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = null;
        void save();
      }, SAVE_DEBOUNCE_MS);
    },
    [save],
  );

  const restoreDefaults = React.useCallback(async () => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    setConfirmReset(false);
    setSaveState('saving');
    setSaveError(null);
    try {
      const result = await resetTuning();
      if (!liveRef.current) return;
      setValues(result.values);
      setClamped([]);
      setSaveState('saved');
      setCloseGuard(false);
      onSaved?.(result.values);
    } catch (error: unknown) {
      if (!liveRef.current) return;
      setSaveError(error instanceof Error ? error.message : String(error));
      setSaveState('error');
    }
  }, [onSaved]);

  /**
   * HM-KT-19 — quay bảng núm về một bản đã lưu. Cùng khuôn `restoreDefaults`: huỷ lượt lưu đang
   * chờ debounce (không thì nó bắn SAU và đè bản vừa quay về), vẽ theo `values` engine trả về.
   * Ném khi hỏng để hộp lịch sử in lỗi tại chỗ.
   */
  const quayLaiBanTuning = React.useCallback(async (ban: number) => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    setConfirmReset(false);
    const result = await revertTuning(ban);
    if (!liveRef.current) return;
    setValues(result.values);
    setClamped([]);
    setSaveState('saved');
    setSaveError(null);
    setCloseGuard(false);
    onSaved?.(result.values);
  }, [onSaved]);
  const nhanNum = React.useCallback(
    (key: string) => {
      const knob = (schemaRef.current ?? []).find((k) => k.key === key);
      return knob ? knobLabel(knob, lang) : key;
    },
    [lang],
  );

  /* --- Đóng ---------------------------------------------------------------------------------
   * Còn thay đổi chưa ghi (đang chờ debounce, hoặc lần lưu trước hỏng) thì KHÔNG đóng lặng lẽ:
   * hỏi lại ngay trong chân drawer. Đóng mà mất thay đổi là mất công vặn hai mươi núm.
   * ---------------------------------------------------------------------------------------- */
  const pending = saveState === 'dirty' || saveState === 'error';

  const requestClose = React.useCallback(() => {
    if (pending) {
      setCloseGuard(true);
      return;
    }
    setConfirmReset(false);
    onClose();
  }, [pending, onClose]);

  /* Escape đóng + Tab ở trong hộp + focus vào tấm khi mở / trả về khi đóng — cùng một hook với hộp
     Nhập nhật ký (C-13). Hộp con (DialogShell) nuốt Escape ở pha capture nên vẫn thắng như trước. */
  const panelRef = React.useRef<HTMLDivElement>(null);
  useDialogKeys(open, panelRef, requestClose);

  const allGroups = React.useMemo<HubGroup[]>(
    () => (schema
      ? (registry ? groupByRegistry(schema, registry, lang) : groupKnobs(schema, groupsMeta, lang))
      : []),
    [schema, registry, groupsMeta, lang],
  );
  /* Lọc theo ô tìm kiếm. Nhóm không khớp bị GIẤU hẳn chứ không làm mờ: 23 thẻ mờ vẫn là 23 thẻ
     phải cuộn qua, mà mục đích của việc gõ vào ô tìm là để bớt phải cuộn. */
  const groups = React.useMemo(
    () => allGroups.filter((g) => matchesQuery(g, query)),
    [allGroups, query],
  );
  /* CHỈ KÊ NHÓM CÓ NÚM. Tab này là bảng NÚM; nhóm «0 núm» gom vào MỘT dòng cuối bảng (tên nhóm, để
     biết nó tồn tại), engine/giấy phép của chúng ở tab Engine & model và trong sổ. Dòng đếm đếm cùng
     tập đang bày. */
  const nhomCoNum = React.useMemo(() => groups.filter((g) => g.knobs.length > 0), [groups]);
  const nhomRong = React.useMemo(() => groups.filter((g) => g.knobs.length === 0), [groups]);

  /* --- Đóng / mở nhóm -----------------------------------------------------------------------
   * `expandAll` dựng lại bảng TỪ `groups`, không hợp nhất với bảng cũ: tên nhóm đã biến mất
   * khỏi schema (đổi tên trong `tuning.py`) sẽ tự rụng khỏi state thay vì nằm lại vĩnh viễn.
   * `collapseAll` là `{}` — xem lại phần đầu file về việc vắng mặt nghĩa là đóng.
   * ---------------------------------------------------------------------------------------- */
  const toggleGroup = React.useCallback((group: string) => {
    setOpenGroups((previous) => ({ ...previous, [group]: !(previous[group] === true) }));
  }, []);

  /* --- ĐI TỚI MỘT MỤC --------------------------------------------------------------------------
   * Ba việc THẬT, đúng thứ tự người dùng cần:
   *   1. đổi tab — nếu không thì cuộn tới một mục đang không được vẽ là cuộn vào hư không;
   *   2. MỞ khối gập của đích (dung lượng · model đóng kèm) — tới nơi mà còn phải bấm một cú nữa
   *      là chỉ đường nửa vời;
   *   3. cuộn tới `[data-hub-nhom]`, ở khung sau khi React đã vẽ tab mới.
   * `block: 'nearest'` chứ không `'center'`: mục đích thường đã nằm trong màn, và một cú nhảy
   * không cần thiết đọc thành «màn hình vừa giật» (§Q6, luật «chọn = đổi nội dung, không hiệu ứng»).
   * ------------------------------------------------------------------------------------------ */
  const diToiMuc = React.useCallback((dich: DichNhom) => {
    setTab(dich.tab);
    if (dich.mo) setOpenGroups((previous) => ({ ...previous, [dich.mo as string]: true }));
    /* Hai khung: một cho lượt vẽ tab mới, một cho thân khối gập vừa được mount.
       `typeof … === 'function'` chứ không gọi thẳng: jsdom KHÔNG cài `scrollIntoView`, và một
       ngoại lệ ném trong rAF không có ai bắt — nó không làm hỏng cú bấm (tab đã đổi ở dòng trên)
       nhưng nó bẩn log của mọi gate đi qua đây. Cuộn là phần THÊM, không phải phần chính. */
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const dinh = panelRef.current?.querySelector(`[data-hub-nhom="${dich.nhom}"]`);
      if (dinh && typeof dinh.scrollIntoView === 'function') dinh.scrollIntoView({ block: 'nearest' });
    }));
  }, []);

  const expandAll = React.useCallback(() => {
    setOpenGroups(Object.fromEntries(groups.map((g) => [g.id, true])));
  }, [groups]);

  const collapseAll = React.useCallback(() => setOpenGroups({}), []);

  /* Đếm nhóm đang mở để hai nút mở-hết / đóng-hết TỰ TẮT khi chúng không còn việc gì để làm.
     Một nút bấm vào mà màn hình không đổi gì là một nút hỏng, dưới con mắt người dùng. */
  const openCount = groups.reduce(
    (total, g) => total + (openGroups[g.id] === true ? 1 : 0),
    0,
  );

  /**
   * Bật HELP kéo theo MỞ HẾT — nếu không, cú bấm đầu tiên trên một màn hình đóng sẵn hoàn toàn
   * là một cú bấm không làm gì nhìn thấy được: "hiện lời giải thích của mọi núm" trong khi
   * không có núm nào trên màn hình. Tắt HELP thì KHÔNG gập lại: người dùng vừa mở ra để đọc,
   * gập hết lại dưới tay họ là ném đi đúng thứ họ vừa tìm.
   */
  const toggleAllHelp = React.useCallback(() => {
    const next = !showAllHelp;
    setShowAllHelp(next);
    if (next) expandAll();
  }, [showAllHelp, expandAll]);

  /* --- Núm nào đã lệch mặc định, đếm theo nhóm ----------------------------------------------
   * Chạy lại mỗi lần `values` đổi, tức mỗi lần THẢ chuột (không phải mỗi frame kéo — `KnobRow`
   * giữ giá trị đang kéo trong state cục bộ của nó). Một vòng lặp 102 phần tử so sánh số: đây
   * là việc của UI, không phải việc phụ thuộc ảnh, nên nó không vi phạm bất biến số 3.
   * ---------------------------------------------------------------------------------------- */
  const editedPerGroup = React.useMemo(() => {
    const counts: Record<string, number> = {};
    /* Đếm theo NHÓM ĐANG HIỆN (`allGroups`), không theo `knob.group`: bố cục do sổ đăng ký quyết, hai
       thứ đó không còn là một — đếm nhầm bảng là con số «đã vặn» của thẻ này thành của thẻ khác. */
    for (const g of allGroups) {
      let n = 0;
      for (const knob of g.knobs) {
        if (!sameValue(readValue(knob, values), knob.default)) n += 1;
      }
      if (n > 0) counts[g.id] = n;
    }
    return counts;
  }, [allGroups, values]);

  /* `aria-controls` cần một id hợp lệ, mà tên nhóm có dấu cách và cả "&" ("Dodge & Burn").
     Đánh số theo vị trí là cách duy nhất không phải bịa ra một hàm slugify cho tiếng Việt. */
  const domId = React.useId();

  if (!open) return null;

  /* ĐẾM TRÊN THỨ ĐANG BÀY, KHÔNG TRÊN SCHEMA: hai vế «N núm · M nhóm» phải đếm cùng một tập (cả hai
     đi qua ô tìm) — tổng schema cạnh số nhóm đã lọc là hai con số nói về hai tập khác nhau. */
  const knobCount = nhomCoNum.reduce((total, g) => total + g.knobs.length, 0);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      {/* MÀN PHỦ TRONG SUỐT: mở Control Center KHÔNG được làm mờ phần hiển thị app — mọi núm đổi CÁCH
          ENGINE TÍNH, và cách duy nhất biết núm đúng hay sai là NHÌN TẤM ẢNH trong lúc vặn. Lớp phủ vẫn
          ở lại để bắt click-ra-ngoài-để-đóng; nó chỉ không VẼ (không nền, không blur). */}
      <div className="absolute inset-0" onClick={requestClose} aria-hidden="true" />

      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Control Center"
        /* Neo cho gate (`check:cchub`, `check:minimax:ui-shell`): hub này CỦA workspace nào, đang ở
           tab nào — đọc thuộc tính, không đoán từ chữ (chữ «Download» còn là nhãn nút tải). */
        data-hub-ws={workspace}
        data-hub-tab={tabHienTai}
        /* Dán phải, 448px, bo 20px ở HAI GÓC TRÁI, nền `canvas` — thẻ của tab đang mở là thẻ
           trắng, và thẻ trắng cần giấy để nổi lên. Không viền trái. */
        className="relative flex h-full w-full max-w-hub flex-col gap-4 rounded-l-card bg-canvas p-6 shadow-raised"
      >
        {/* --- Header. Không kẻ hairline dưới header. --- */}
        <div className="flex shrink-0 items-center gap-3">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-control bg-brand text-on-brand [&>svg]:size-4">
            <Sliders aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            {/* Nhãn «Engine Configuration Hub»; tên FILE/component giữ `ControlCenter` — người dùng đọc
                nhãn chứ không đọc tên file. */}
            {/* `title` vì ô này cắt thật khi hẹp. */}
            <div className="truncate text-title text-ink" title={tr('Config Hub')}>
              {tr('Config Hub')}
            </div>
            {/* PHỤ ĐỀ = TÊN WORKSPACE + WORDMARK — «hub này của workspace nào» đứng ở đầu màn. Con số
                «{k} núm · {g} nhóm» của Retouch đi theo bảng núm ở tab Nâng cao (`data-hub-dem`), vì
                hai vế của nó đếm đúng cái bảng ấy. */}
            <div className="flex min-w-0 items-baseline gap-2 text-caption text-ink-soft">
              <span className="truncate">{tr(TEN_WORKSPACE[workspace])}</span>
              {/* Wordmark: `text-label-xs` đã caps-native (giãn sẵn) — không thêm tracking (luật T7). */}
              <span className="shrink-0 text-label-xs text-ink-mute">{WORDMARK[workspace]}</span>
            </div>
          </div>
          {/* NÚT CHUYỂN NGÔN NGỮ — chữ chứ không cờ: cờ là quốc gia, đây là ngôn ngữ. Hiện tên
              ngôn ngữ SẼ CHUYỂN TỚI (đang vi thì ghi EN) — quy ước phổ biến nhất và ngắn nhất. */}
          <Button
            size="sm"
            variant="ghost"
            className="shrink-0 tracking-caps"
            title={langLabel}
            aria-label={langLabel}
            onClick={toggleLang}
          >
            {lang === 'vi' ? 'EN' : 'VI'}
          </Button>
          {/* Nút đóng đứng một mình, có mặt ở mọi workspace. */}
          <div className="flex shrink-0 items-center gap-1">
            <IconButton variant="secondary" aria-label={tr('Close Control Center')} onClick={requestClose}>
              <X />
            </IconButton>
          </div>
        </div>

        {/* ── THANH TAB ─────────────────────────────────────────────────────────────────────────
            Bốn hub cùng MỘT bộ mục, cùng thứ tự: Engine & model · Mặc định · Nâng cao · Hệ thống.
            Workspace không có phần «Nâng cao» (Download, MiniMax) thì thanh bỏ tab ấy — không để
            một tab trống. TAB TRÊN chứ không thanh mục bên trái: drawer hẹp, một cột mục 120 px ép
            nội dung dưới bề ngang mà một `ModelCard` ba nút cần.
            `SegmentedControl` là primitive chung — đoạn đang chọn LÕM (§LOM), không tự vẽ. */}
        <SegmentedControl
          fullWidth
          size="sm"
          /* `dieuhuong`: thanh này nói «bạn đang ĐỨNG ở tab nào», không phải «giá trị nào đang
             được đặt» — xem prop `variant`. Ở chế độ tối, đoạn lõm `bg-pressed` chỉ lệch rãnh 11
             mức xám nên bốn ô trông gần như nhau; nền brand đặc thì không nhầm được. */
          variant="dieuhuong"
          className="shrink-0"
          aria-label={tr('Config Hub sections')}
          value={tabHienTai}
          onChange={setTab}
          options={dsTab.map((id) => ({ value: id, label: tr(NHAN_TAB[id]) }))}
        />

        {/* Ô TÌM + ĐẾM — chỉ ở tab Nâng cao của Retouch, vì ô tìm chỉ lọc NHÓM NÚM (`matchesQuery`)
            và hai con số đếm đúng bảng ấy. Đặt NGOÀI vùng cuộn để không trôi mất khi đang cuộn. */}
        {hienNum && tabHienTai === 'nangcao' ? (
        <>
        {/* NHÃN MỤC CỦA TAB NÂNG CAO: `check:cchub` mục 5 đòi mọi ô workspace × tab bày ít nhất một
            MỤC CÓ TÊN — không mở thẳng vào một ô tìm và các thẻ nhóm mà không dòng nào nói bảng ấy là gì. */}
        <HubMuc
          data-hub-muc="knobs"
          className="shrink-0 pb-2"
          icon={<SlidersHorizontal />}
          title={tr('Image engine knobs')}
          info={tr('Every knob the image engine exposes, grouped the way the engine groups them. Changes here apply to the next render; nothing is written until you press Save.')}
        />
        <div className="flex shrink-0 items-center gap-2 pb-3">
          <input
            type="search"
            value={query}
            placeholder={tr('Search groups, engines or knobs…')}
            aria-label={tr('Search groups, engines or knobs…')}
            onChange={(event) => setQuery(event.currentTarget.value)}
            /* Khuôn input CHUẨN của app (như TEXT_INPUT bên ExportDialog): `outline-none` chỉ an toàn vì
               `focus:border-brand-line` thay nó — bấm chuột vào ô cũng có dấu hiệu focus. */
            className="h-control-md min-w-0 flex-1 rounded-control border border-hairline bg-sunken px-3
                       text-body text-ink outline-none placeholder:text-ink-mute
                       focus:border-brand-line"
          />
          {/* Ba nút cách nhau 4 px thành MỘT cụm, cách ô tìm 8 px — cùng luật gom nhóm mà hàng
              tiêu đề đang dùng cho cụm nút của nó. */}
          <div className="flex shrink-0 items-center gap-1">
            <IconButton
              aria-label={tr('Open every group')}
              title={tr('Open every group')}
              disabled={groups.length === 0 || openCount === groups.length}
              onClick={expandAll}
            >
              <ChevronsUpDown />
            </IconButton>
            <IconButton
              aria-label={tr('Close every group')}
              title={tr('Close every group')}
              disabled={openCount === 0}
              onClick={collapseAll}
            >
              <ChevronsDownUp />
            </IconButton>
            <IconButton
              variant={showAllHelp ? 'primary' : 'ghost'}
              aria-label={tr("Show every knob's explanation at once")}
              title={tr("Show every knob's explanation at once")}
              aria-pressed={showAllHelp}
              onClick={toggleAllHelp}
            >
              <HelpCircle />
            </IconButton>
            {/* «CÁC BẢN ĐÃ LƯU» của bảng núm — vào CỤM NÚT CỦA BẢNG chứ không vào chân drawer: chân đã
                vừa khít «Khôi phục mặc định» + «đã lưu» + «Lưu» (luật B4 — thêm nút có chữ là «Lưu» rơi
                xuống dòng hai). Cùng khuôn icon + `aria-label`/`title` với ba nút cạnh nó. */}
            <PopoverAnchor
              popover={moLichSu ? (
                <LichSuCauHinh
                  title={tr('Saved versions of the engine knobs')}
                  tai={tuningHistory}
                  quayLai={quayLaiBanTuning}
                  nhanKhoa={nhanNum}
                />
              ) : null}
              onDismiss={() => setMoLichSu(false)}
            >
              <IconButton
                aria-label={tr('Saved versions of the engine knobs')}
                title={tr('Every save of these knobs is kept — go back to an earlier one')}
                aria-expanded={moLichSu}
                disabled={schema === null || saveState === 'saving'}
                onClick={() => setMoLichSu((v) => !v)}
              >
                <History />
              </IconButton>
            </PopoverAnchor>
          </div>
        </div>
        {/* Con số ĐẾM TỪ SCHEMA và đếm ĐÚNG THỨ ĐANG BÀY: cả hai vế đi qua ô tìm.
            `data-hub-dem` là neo cho `check:cchub` mục 3. */}
        <p data-hub-dem className="-mt-1 shrink-0 text-caption text-ink-soft">
          {schema ? tr('{k} knobs · {g} groups', { k: knobCount, g: nhomCoNum.length }) : tr('Engines, knobs, and what is not built yet')}
        </p>
        </>
        ) : null}

        {/* --- Thân: cuộn bên trong chính nó --- */}
        {/* `pb-2`: không có nó, thẻ cuối bị CẮT NGANG sát hàng nút chân drawer. */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-2" data-hub-body={tabHienTai}>
          <HubTabProvider value={tabHienTai}>
          {hienNum && tabHienTai === 'nangcao' ? (
            /* ── RETOUCH › NÂNG CAO = BẢNG NÚM ENGINE ẢNH — các thẻ nhóm trên nền canvas; ở tab riêng
                  nên ba tab kia của Retouch không phải cuộn qua nó. ── */
            <>
            {!hienNum ? null : loadError !== null ? (
              <Callout tone="error">
                <p>{tr('Could not read the knob table from the engine.')}</p>
                <p className="mt-1 text-mono-sm">{loadError}</p>
                <Button size="sm" className="mt-2" onClick={() => void load()}>
                  {tr('Try again')}
                </Button>
              </Callout>
            ) : schema === null ? (
              /* Skeleton: 10 khối 88px trên nền `sunken`. Không spinner — một danh sách đang tới
                 trông giống một danh sách, không giống một cái vòng quay. */
              Array.from({ length: SKELETON_BLOCKS }, (_, index) => (
                <div key={index} className="h-22 shrink-0 animate-pulse rounded-card bg-sunken" />
              ))
            ) : groups.length === 0 && query.trim() !== '' ? (
              /* Tìm không ra thì NÓI RA — danh sách trống không giải thích đọc thành "hỏng". CHỈ khi
                 có chữ trong ô tìm: ô rỗng thì chưa có lượt tìm nào; engine tắt thì nhánh lỗi ở trên
                 đã nói. */
              <p className="shrink-0 px-1 text-caption text-ink-mute">{tr('No group matches “{q}”.', { q: query })}</p>
            ) : (
              <>
              {nhomCoNum.map((g, index) => {
                const { id: group, knobs } = g;
                const groupOpen = openGroups[group] === true;
                const edited = editedPerGroup[group] ?? 0;
                const bodyId = `${domId}-group-${index}`;

                return (
                  <Card key={group} padding="md" className="shrink-0">
                    {/*
                      CẢ HÀNG TIÊU ĐỀ LÀ CÁI NÚT, không riêng mũi tên: người dùng bấm vào tên nhóm vì
                      đó là thứ họ đang đọc. `items-center` (không `items-baseline`): hàng có một Chip
                      cao 20px, baseline chữ trong pill không phải baseline tiêu đề.
                    */}
                    <button
                      type="button"
                      /* Chỉ đổi MÀU CHỮ khi rê chuột. Một nền `sunken` chạy hết chiều ngang sẽ
                         cần bo góc và lề âm để không đâm vào lề 20px của thẻ — tức là chế ra một
                         hình dạng mới. Chữ đậm lên đã đủ nói "bấm được". */
                      className="group flex w-full items-center gap-2 text-left transition-colors"
                      aria-expanded={groupOpen}
                      aria-controls={bodyId}
                      onClick={() => toggleGroup(group)}
                    >
                      <span
                        className="inline-flex shrink-0 text-ink-mute group-hover:text-ink [&>svg]:size-4"
                        aria-hidden="true"
                      >
                        {groupOpen ? <ChevronDown /> : <ChevronRight />}
                      </span>
                      {/* Tên nhóm núm đến từ SCHEMA của engine — «Tách nền», «Dò mặt & căn mặt»,
                          «Bộ nhớ đệm»: 23 câu tiếng Việt viết thường, và `text-label` giãn cả 23.
                          Token chọn theo chuỗi; xem capsTracking.ts. */}
                      <span className={cn('min-w-0 flex-1 truncate text-ink-soft group-hover:text-ink', nhanTheoChu(g.title))}>
                        {g.title}
                      </span>
                      {/* Trạng thái của cỗ máy — thứ phân biệt "chưa có" với "có mà chưa vặn được".
                          Nhóm đang chạy bình thường KHÔNG đeo huy hiệu: 15 huy hiệu "đang chạy"
                          cạnh nhau thì cái duy nhất đáng chú ý (đang treo) chìm nghỉm. */}
                      {g.status && g.status !== 'active' ? (
                        <Chip
                          tone={g.status === 'partial' ? 'blue' : 'neutral'}
                          size="micro"
                          title={tr(STATUS_TITLE_EN[g.status] ?? g.status)}
                        >
                          {tr(STATUS_LABEL_EN[g.status] ?? g.status)}
                        </Chip>
                      ) : null}
                      {/*
                        DẤU HIỆU "TRONG ĐÂY CÓ NÚM ĐÃ VẶN" — thứ giữ cho việc gập không nuốt mất
                        thông tin. Có CHỮ SỐ chứ không chỉ có màu: xanh brand đơn thuần thì trên
                        màn hình chỉnh sai hay ảnh chụp đen trắng nó biến mất, và Chip.tsx §1 cấm
                        để màu là thông tin duy nhất.
                      */}
                      {edited > 0 ? (
                        <Chip
                          tone="blue"
                          size="micro"
                          title={edited === 1
                            ? tr('1 knob in this group differs from its default')
                            : tr('{n} knobs in this group differ from their defaults', { n: edited })}
                        >
                          {tr('{n} EDITED', { n: edited })}
                        </Chip>
                      ) : null}
                      <span className="shrink-0 text-mono-sm text-ink-mute">{knobs.length}</span>
                    </button>

                    {/*
                      Thân nhóm KHÔNG MOUNT khi đóng, và khoảng 12px nằm ở `mt-3` của THÂN chứ không
                      ở `mb-3` của tiêu đề — không thì mỗi thẻ đóng chừa 12px trống dưới đáy.
                    */}
                    {groupOpen ? (
                      <div id={bodyId} className="mt-3 flex flex-col gap-4">
                        {/* NHÓM NÀY LÀM GÌ — câu ở mức NHÓM; mức từng núm đã có help riêng, lặp lại
                            một câu cho mọi núm là nhiễu chứ không phải rõ. */}
                        {g.desc ? (
                          <p className="text-caption text-ink-soft">{g.desc}</p>
                        ) : null}

                        {/* ĐANG CHẠY BẰNG GÌ — yêu cầu số 2. Mỗi dòng một cỗ máy: tên, chỗ nó
                            sống, giấy phép, và với model AI thì cả dung lượng THẬT trên đĩa.
                            Model khai mà không có file thì nói thẳng "thiếu" — chỗ này là nơi
                            duy nhất người dùng nhìn ra được vì sao một chức năng im lặng kém đi. */}
                        {g.engines.length > 0 ? (
                          <ul className="flex flex-col gap-1.5">
                            {g.engines.map((e) => (
                              <li key={`${e.name}-${e.module}`} className="flex min-w-0 items-baseline gap-2">
                                <span
                                  aria-hidden="true"
                                  /* `warn-ink` chứ không `warn`: bảng màu của app có warn-tint /
                                     warn-line / warn-ink, KHÔNG có `--color-warn`. Viết `bg-warn`
                                     thì Tailwind không sinh ra lớp nào và chấm biến mất — bắt
                                     được đúng ở LaMa (đang treo) khi soi trên màn hình thật. */
                                  className={cn(
                                    'mt-1.5 size-1.5 shrink-0 rounded-full',
                                    e.status === 'active' ? 'bg-brand'
                                      : e.status === 'partial' ? 'bg-brand/50'
                                        : e.status === 'suspended' ? 'bg-warn-ink' : 'bg-ink-mute/50',
                                  )}
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="text-caption text-ink">{e.name}</span>
                                  <span className="text-caption text-ink-mute">
                                    {' · '}{e.license}
                                    {e.model_file ? ` · ${modelSize(e, lang)}` : ''}
                                  </span>
                                  {engineNote(e, lang) ? (
                                    <span className="block text-caption text-ink-mute">
                                      {engineNote(e, lang)}
                                    </span>
                                  ) : null}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : null}

                        {/* Nhóm CÓ THẬT nhưng chưa núm nào — nói ra, đừng để một thẻ rỗng. Thẻ
                            rỗng đọc thành "hỏng"; một câu giải thích đọc thành "chưa tới lượt". */}
                        {knobs.length === 0 ? (
                          <p className="text-caption text-ink-mute">{tr('This group has no knobs yet — its parameters are still constants in code, or the engine is not wired up.')}</p>
                        ) : null}
                        {knobs.map((knob) => (
                          <KnobRow
                            key={knob.key}
                            knob={knob}
                            spec={g.specs[knob.key]}
                            value={readValue(knob, values)}
                            ipd={ipd ?? null}
                            lang={lang}
                            helpOpen={showAllHelp || openHelp[knob.key] === true}
                            onToggleHelp={() =>
                              setOpenHelp((previous) => ({
                                ...previous,
                                [knob.key]: !(previous[knob.key] === true),
                              }))
                            }
                            onChange={(next) => writeValue(knob.key, next)}
                          />
                        ))}
                      </div>
                    ) : null}
                  </Card>
                );
              })}
              {/* ── NHÓM KHÔNG CÓ NÚM: MỘT BẢNG DẪN ĐƯỜNG, KHÔNG PHẢI MỘT DANH SÁCH TÊN ──────
                    Mỗi hàng: tên nhóm · nó được điều khiển bằng CÁI GÌ · đích đến; bấm vào là hub đổi
                    tab + mở khối + cuộn tới nơi (`diToiMuc`). Nhóm chưa có đích khai trong
                    `lib/hubDich.ts` vẫn được kê — nhưng nói thẳng là chưa có chỗ chỉnh. `check:cchub`
                    mục 4 canh: mọi `data-hub-nhom` mà bảng trỏ tới đều phải tồn tại thật trong cây. */}
              {nhomRong.length > 0 ? (
                <Disclosure
                  data-hub-chua-num
                  className="shrink-0"
                  open={openGroups[DAN_DUONG_ID] === true}
                  onToggle={() => toggleGroup(DAN_DUONG_ID)}
                  summary={(<>{tr('Configured elsewhere')} <span className="text-mono">{nhomRong.length}</span></>)}
                >
                  <div className="mt-1 flex flex-col gap-1">
                    {nhomRong.map((g) => {
                      const dich = dichCuaNhom(g.id);
                      if (!dich) {
                        /* Không có đích = chưa có chỗ chỉnh THẬT. Nói ra bằng đúng chữ ấy; đừng
                           dựng một hàng bấm được dẫn đi đâu đó cho đủ bộ. */
                        return (
                          <ListRow
                            key={g.id}
                            title={g.title}
                            subtitle={tr('No setting yet — this engine runs on fixed values.')}
                          />
                        );
                      }
                      return (
                        <button
                          key={g.id}
                          type="button"
                          className="w-full text-left"
                          onClick={() => diToiMuc(dich)}
                        >
                          <ListRow
                            interactive
                            title={g.title}
                            subtitle={tr(dich.bang)}
                            tooltip={tr(dich.nhan)}
                            trailing={(
                              <span className="flex shrink-0 items-center gap-1 text-caption text-ink-soft">
                                {tr(dich.nhan)}
                                <ArrowUpRight className="size-3.5" aria-hidden />
                              </span>
                            )}
                          />
                        </button>
                      );
                    })}
                  </div>
                </Disclosure>
              ) : null}
              </>
            )}
            </>
          ) : (
            /* ── MỘT CỘT MỤC CHO TAB ĐANG MỞ. Đầu mục (`HubMuc`, 18/600 + glyph + số đếm ở mép phải)
                  đứng TRÊN nền tab; thân của nó là một thẻ — đúng hai cấp hộp, và hai mục cạnh nhau
                  đọc ra là hai thứ. `gap-6` giữa các mục: khoảng cách nói «khác nhau», không kẻ vạch
                  (luật §4). ── */
            <div className="flex min-w-0 shrink-0 flex-col gap-6">
              <>
                {/* ═══ ENGINE & MODEL ══════════════════════════════════════════════════════════
                    Retouch: engine Python + bảy kho model + chức năng chưa xong. MiniMax: khối
                    engine riêng (tự hỏi Rust) rồi tới slot. Cut/Download: trọn phần nằm trong slot. */}
                {tabHienTai === 'engine' && laRetouch ? (
                  <>
                    {/* KHẢO SÁT: «engine» của Retouch là tiến trình Python + model, đóng TRONG `.app`.
                        Không tải nóng được — engine với vỏ app là một bản dựng duy nhất, phiên bản
                        `/health` và phiên bản DMG đi cùng nhau. Nên `mode='withApp'`, không nút tải.
                        Ở ĐÂY MỚI CÓ «YÊU CẦU RESTART» THẬT: cài xong bản mới mà engine cũ còn sống
                        trong RAM. Nút dùng lại ĐÚNG `doRestartEngine` của tab Hệ thống — một hàm,
                        một `restartState`, hai chỗ bấm. Không có cơ chế restart thứ hai. */}
                  <EngineBlock
                    engineName={tr('Retouch engine (Python + models)')}
                    /* `null` = vòng hỏi /health chưa xong · `''` = hỏi rồi mà engine không trả lời.
                       Ba trạng thái, đúng §I-9 — «đang hỏi» và «không thấy» là hai màn hình khác. */
                    version={engineHealthState === 'checking' ? null : engineVersion ?? ''}
                    /* BA Ô SỐ LIỆU: phiên bản engine · API · số kho model — ba sự thật cùng loại ở cùng một
                       tầng. Ô «Model AI» đếm từ `KHO_MODEL`, cùng nguồn với số ở đầu mục ngay dưới. */
                    soLieu={[
                      engineApiVersion ? { nhan: tr('API'), gia: engineApiVersion, mono: true } : null,
                      { nhan: tr('AI models'), gia: String(KHO_MODEL.length) },
                    ]}
                    mode="withApp"
                    checking={kiemBanApp.checking}
                    checkResult={kiemBanApp.message}
                    checkFound={kiemBanApp.found}
                    onCheck={kiemBanApp.check}
                    /* CHỈ mời khởi động lại khi lượt kiểm vừa nói CÓ bản mới — đó là lúc câu «engine
                       trong RAM có thể là đời cũ» thành sự thật. Ngoài lúc đó thì nút khởi động lại
                       ở chân drawer vẫn còn nguyên cho ai cần; mọc một dải cảnh báo thường trực chỉ
                       dạy người ta bỏ qua nó. */
                    restartNeeded={kiemBanApp.found}
                    restartBusy={restartState === 'busy'}
                    onRestart={() => void doRestartEngine()}
                    restartNote={tr('After installing the new build, restart the engine so it stops running the code that is still in memory.')}
                  />

                    {/* KHO TRỌNG SỐ — một nhãn mục chung, rồi mỗi kho một khối «nhãn + chip · ModelCard ·
                        thư mục (gập)». Chỗ DÙNG chúng (tab AI, hộp Xuất, Chỉnh chân dung) chỉ chỉ đường
                        về đây — chỉ Trung tâm cấu hình tải/xoá/dời. */}
                    <HubMuc
                      data-hub-muc="ai-models"
                      icon={<Package />}
                      title={tr('AI models')}
                      /* SỐ ĐẾM TỪ DỮ LIỆU (`KHO_MODEL`), không gõ tay: thêm/bớt một kho là con số tự theo. */
                      meta={tr('{n} models', { n: KHO_MODEL.length })}
                      khung={false}
                    >
                    {/* `gap-6` giữa các kho, `gap-3` bên trong mỗi kho: khoảng cách nói «đây là N thứ» — không
                        kẻ vạch, không lồng thêm hộp (luật §4). */}
                    {/* NEO `data-hub-nhom`: hai kho này là ĐÍCH của hai nhóm không có núm trong sổ đăng ký —
                        `future_engines` (sinh ảnh + phục hồi chi tiết) và `upscaler`. `check:cchub` mục 4
                        canh cho chúng không biến mất. */}
                      {KHO_MODEL.map((k) => (
                        <div key={k.id} data-hub-nhom={k.nhom}>
                          {'Khoi' in k ? <k.Khoi /> : <ModelKhoBlock moTa={k.moTa} />}
                        </div>
                      ))}
                    </HubMuc>

                    {/* BẢY FILE MODEL ĐÓNG KÈM `.app` — nhóm `ai_models` của sổ. Không tải/xoá/dời
                        được, nên nó là một TỜ KHAI chứ không phải một kho: xem `ModelKemTheoBlock`. */}
                    <ModelKemTheoBlock
                      registry={registry}
                      lang={lang}
                      open={openGroups[AI_KEM_ID] === true}
                      onToggle={() => toggleGroup(AI_KEM_ID)}
                      bodyId={`${domId}-ai-kem`}
                    />

                    {/* CHỨC NĂNG CHƯA HOÀN THIỆN — đọc `/registry` đã nạp lúc mở drawer, KHÔNG
                        chép bảng. Sổ trống (engine cũ) thì khối không mọc. */}
                    {chuaXong.length > 0 ? (
                      <Disclosure
                        data-hub-muc="unfinished"
                        open={openGroups[CHUA_XONG_ID] === true}
                        onToggle={() => toggleGroup(CHUA_XONG_ID)}
                        summary={(<>{tr('Unfinished features')} <span className="text-mono">{chuaXong.length}</span></>)}
                      >
                        <div className="mt-1 flex flex-col gap-1" id={`${domId}-chua-xong`}>
                      {chuaXong.map((h) => (
                        <ListRow
                          key={h.key}
                          title={h.ten}
                          subtitle={h.lyDo}
                          tooltip={h.noi}
                          trailing={(
                            <Chip size="micro" tone={h.status === 'partial' ? 'blue' : 'neutral'} title={tr(STATUS_TITLE_EN[h.status] ?? h.status)}>
                              {tr(STATUS_LABEL_EN[h.status] ?? h.status)}
                            </Chip>
                          )}
                        />
                      ))}
                        </div>
                      </Disclosure>
                    ) : null}
                  </>
                ) : null}
                {/* KHỐI ENGINE của MiniMax đứng TRÊN hai thẻ gói trong slot: «engine nào, bản nào» là câu
                    hỏi đầu tiên. Không đi qua `minimaxSlot` — xem đầu file `MiniMaxEngineBlock.tsx`. */}
                {tabHienTai === 'engine' && coMiniMax ? <MiniMaxEngineBlock /> : null}

                {/* ═══ MẶC ĐỊNH ═════════════════════════════════════════════════════════════════
                    Retouch: lớp phủ khuôn mặt (+ chú giải màu gập) và mặc định sinh ảnh. Ba
                    workspace kia: thư mục xuất, chế độ cắt, clipboard/cookie… — trong slot. */}
                {tabHienTai === 'macdinh' && coOverlay ? (
                  <>
                    {/* LỚP PHỦ KHUÔN MẶT — chuyển từ tab Reshape vào đây theo yêu cầu (slot do vỏ
                        app bơm: cụm này cần store, màn hình này thì không). Thường trực, không gập —
                        mười một công tắc này là thứ bật/tắt liên tục trong lúc soi một khuôn mặt. */}
                    <HubMuc
                      data-hub-muc="face-overlay"
                      /* Neo của nhóm `debug` trong sổ đăng ký: «các lớp phủ để nhìn thấy thứ engine
                         đang thấy». Nó không cần núm — mười một công tắc NÀY chính là nó. */
                      data-hub-nhom="debug"
                      icon={<ScanFace />}
                      title={tr('Face overlay')}
                      info={tr('Toggle the diagnostic layers drawn over the face: face frame, anatomical oval, landmarks. Changes what you see on the canvas, never the exported pixels.')}
                    >
                      {overlaySlot}
                    </HubMuc>
                  </>
                ) : null}
                {tabHienTai === 'macdinh' && laRetouch ? (
                  <>
                    {/* MẶC ĐỊNH XUẤT ẢNH — đích của nhóm `export`. KHÔNG state mới: cùng `useStore` +
                        `retouch.exportPrefs.v1` mà hộp thoại Xuất và ⌘E đọc. Xem `hub/MacDinhXuatBlock.tsx`. */}
                    <HubMuc
                      data-hub-muc="export-defaults"
                      data-hub-nhom="export"
                      icon={<ImageDown />}
                      title={tr('Export')}
                      info={tr('Where batches land and in what format. The Export dialog can still override any of it for one batch; this is what it starts from.')}
                    >
                      <MacDinhXuatBlock />
                    </HubMuc>
                    {/* LUẬT EXIF → PRESET (HM-RT-26) — «app cư xử thế nào khi ẢNH VÀO», tức đúng câu
                        hỏi của tab Mặc định. Danh sách sống ở `useLuatExifStore`; xem đầu `hub/LuatExifBlock.tsx`. */}
                    <HubMuc
                      data-hub-muc="luat-exif"
                      icon={<Wand2 />}
                      title={tr('Auto presets on import')}
                      info={tr('When photos are added, each rule whose camera, serial, lens, ISO, aperture, focal length or folder matches applies its presets — only to photos nobody has edited yet, as one undo step. Rules run top to bottom; a later rule wins on the same tab.')}
                    >
                      <LuatExifBlock />
                    </HubMuc>
                    {/* LÔ KHÔNG MỞ APP (HM-KT-21) — cũng là «ảnh VÀO thì làm gì», nhưng ở ngoài app:
                        khối dựng câu lệnh `tools/sky_lo.py` để chép sang Terminal. Xem đầu `hub/LoKhongAppBlock.tsx`. */}
                    {coLoKhongApp ? (
                      <HubMuc
                        data-hub-muc="lo-khong-app"
                        icon={<SquareTerminal />}
                        title={tr('Batch without opening the app')}
                        info={tr('Builds a command for Terminal: export a whole folder with your presets overnight, or watch a tethering folder and export each new photo as it lands. The app does not need to stay open, and does not run it for you.')}
                      >
                        <LoKhongAppBlock />
                      </HubMuc>
                    ) : null}
                    <HubMuc data-hub-muc="sdcpp-defaults" icon={<Cpu />} title={tr('Image generation (sd.cpp)')}>
                      <SdcppMacDinhBlock />
                    </HubMuc>
                  </>
                ) : null}

                {/* ═══ HỆ THỐNG — có mặt ở cả bốn hub ═══════════════════════════════════════════
                    Chung vì đĩa là đĩa của cả app, engine Python là engine chung, log/bản mới là chuyện
                    của app. Mỗi hành động bảo trì một hàng có tên + một dòng nói nó làm gì, giữ NGUYÊN
                    `aria-label`/`title` (gate `check:shell`, `check:minimax:ui-shell` tra bằng nhãn ấy). */}
                {tabHienTai === 'hethong' ? (
                  <>
                    {/* ── MÀU GIAO DIỆN ───────────────────────────────────────────────────────────────
                        Ở tab HỆ THỐNG vì là thiết lập cấp APP, và tab này có mặt ở cả bốn hub. Người dùng
                        chọn MỘT màu, năm token brand suy ra bằng công thức rút ngược từ bộ xanh mặc định
                        — xem `lib/mauThuongHieu.ts`. */}
                    <HubMuc
                      data-hub-muc="mau-giao-dien"
                      icon={<Palette />}
                      title={tr('Interface colour')}
                      info={tr('Changes the accent colour across the whole app. Light and dark each get their own shades, worked out from the colour you pick.')}
                    >
                      {/* HÀNG Ô TRÒN, KHÔNG NHÃN — khuôn «Accent colour» của macOS. Tám ô là LỐI TẮT, không
                          phải giới hạn: ô cuối mở bộ chọn màu, và `apMau()` nhận bất kỳ hex nào. */}
                      <div className="flex flex-wrap items-center gap-3" role="radiogroup" aria-label={tr('Interface colour')}>
                        {MAU_GOI_Y.map((hex) => {
                          const dangChon = hex.toLowerCase() === mauUi.toLowerCase();
                          return (
                            <button
                              key={hex}
                              type="button"
                              role="radio"
                              aria-checked={dangChon}
                              aria-label={hex}
                              title={hex}
                              data-mau={hex}
                              onClick={() => doiMau(hex)}
                              className={cn(
                                'size-7 shrink-0 rounded-full outline-offset-2 transition-[outline-width]',
                                dangChon ? 'outline-2 outline-ink-soft' : 'outline-0 outline-transparent hover:outline-2 hover:outline-hairline',
                              )}
                              style={{ backgroundColor: hex }}
                            >
                              {/* Dấu tick nằm TRONG ô và lấy mực theo chính màu ấy — cùng phép đo
                                  mà `--color-on-brand` dùng, nên một ô vàng không đeo tick trắng. */}
                              {dangChon ? (
                                <Check className="mx-auto size-4" style={{ color: mucTrenNen(hex) }} aria-hidden />
                              ) : null}
                            </button>
                          );
                        })}

                      </div>

                      {/* Ô THỨ CHÍN — BỘ CHỌN MÀU CỦA CHÍNH APP (`ColorPickerPopover`: SV + hue + ống hút +
                          RGB + hex, cùng bộ ở «Tài liệu mới» và trình sửa gradient) — app chỉ có MỘT bộ
                          chọn màu, không dùng bảng màu của trình duyệt. Nút mở chiếm trọn dòng vì popover
                          NEO THEO BỀ RỘNG NÚT — hợp đồng của chính file ấy. */}
                      <ColorPickerPopover
                        label={tr('Custom colour')}
                        value={mauUi}
                        onChange={(hex) => doiMau(hex)}
                      />

                      <div className="flex flex-wrap items-center gap-3">
                        {/* Mã màu đang dùng, và đường về mặc định. Mã hiện ra vì nó là thứ người ta
                            chép sang máy khác; nút về mặc định vì một màu chọn nhầm phải có đường lui
                            rẻ hơn là dò lại đúng ô xanh cũ. */}
                        <span className="ml-1 text-mono text-ink-soft">{mauUi}</span>
                        {mauUi.toLowerCase() !== MAU_MAC_DINH ? (
                          <Button variant="ghost" size="sm" onClick={() => doiMau(MAU_MAC_DINH)}>
                            {tr('Reset')}
                          </Button>
                        ) : null}
                      </div>
                    </HubMuc>

                    {/* ── PHÍM TẮT ─────────────────────────────────────────────────────────────────────
                        Ở tab HỆ THỐNG (có ở cả bốn hub) để không phải chép mục vào bốn slot. Mục KHÔNG bày
                        bảng phím trong hub (lưới hai cột cao 600px không vừa drawer): nó bày SỰ THẬT TÓM
                        TẮT (bao nhiêu phím, mấy phím đã đổi) rồi mở bảng thật. */}
                    <HubMuc
                      data-hub-muc="phim-tat"
                      icon={<Keyboard />}
                      title={tr('Keyboard shortcuts')}
                      info={tr('Every shortcut this workspace listens to, plus the ones that work everywhere in the app. Click a shortcut in the sheet, then press the new key combination.')}
                      meta={<span className="text-mono">{tr('{n} shortcuts', { n: String(soPhim.tong) })}</span>}
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="min-w-0 flex-1 text-caption text-ink-soft">
                          {soPhim.daDoi > 0
                            ? tr('{n} of them you have changed.', { n: String(soPhim.daDoi) })
                            : tr('All of them are still at their defaults.')}
                        </span>
                        <Button variant="secondary" size="sm" icon={<Keyboard />} onClick={moBangPhimTat}>
                          {tr('Open the shortcut sheet')}
                        </Button>
                      </div>
                    </HubMuc>

                    <HubMuc
                      data-hub-muc="maintenance"
                      icon={<Wrench />}
                      title={tr('Maintenance & logs')}
                      info={tr('Engine restart, the log folder, the bug-report bundle, the crash-report prompt and the manual update check. None of these touch your photos, your edits or the knob table.')}
                    >
                    <div className="flex flex-col gap-1" id={`${domId}-bao-tri`}>
                    {/* KHỞI ĐỘNG LẠI ENGINE — ca «app đã cập nhật, engine còn chạy mã cũ»: chip đỏ Header
                        chỉ lo ca engine CHẾT; ca engine-sống-mà-cũ chỉ có cửa này. */}
                    <HangBaoTri
                      icon={<RefreshCw className={restartState === 'busy' ? 'motion-safe:animate-spin' : undefined} />}
                      nhan={restartState === 'busy' ? tr('Restarting…') : tr('Restart engine')}
                      phu={exportRunning
                        ? tr('An export is running — restarting would kill the batch. Wait for it to finish or cancel it first.')
                        /* Vế «ảnh đang xem giữ nguyên» chỉ đúng ở Retouch. */
                        : laRetouch
                          ? tr('Stop the Python engine and start it again — use after updating the app so the engine picks up new code. Takes a few seconds; the photo on stage stays put.')
                          : tr('Stop the Python engine and start it again — use after updating the app so the engine picks up new code. Takes a few seconds.')}
                      /* Khoá khi đang xuất lô (SH-07): giết engine giữa lô là ảnh dở trên đĩa. */
                      disabled={restartState === 'busy' || saveState === 'saving' || exportRunning}
                      onClick={() => void doRestartEngine()}
                    />
                    {/* ── NHẬT KÝ ENGINE ───────────────────────────────────────────────────────────────
                           ĐƯỜNG DẪN LÀ MỘT `PathField` — cách vẽ đường dẫn duy nhất của app (ô mono cắt
                           đuôi, `title` = đường đầy đủ). KHÔNG gắn `onOpen`: nút «Mở thư mục» đã ở hàng
                           ngay dưới, hai nút cùng tên cạnh nhau là bắt đoán.
                           DÒNG CỠ TỔNG đếm ĐÚNG những file nút Gửi sẽ gói (Rust dùng chung
                           `danh_sach_goi_log`) — con số này và cỡ .zip không thể lệch. */}
                    <div data-hub-nhom="logging" className="mb-2 mt-1 flex flex-col gap-1.5">
                      {/* CẤP ĐỘ đứng TRÊN đường dẫn: thứ tự đọc là «ghi bao nhiêu → ghi vào đâu →
                          gói lại gửi đi». Hàng tự biến mất với engine cũ (không có `/logs/level`) —
                          xem `hub/MucNhatKyRow.tsx`. */}
                      <MucNhatKyRow domId={domId} />
                      <PathField
                        label={tr('Engine log folder')}
                        path={logInfo?.thuMuc ?? ''}
                        /* Ô rỗng nói NGẮN («Chưa ghi» / «Chỉ có trong app»); vì sao thì nằm ở chấm
                           «?» ngay cạnh nhãn — luật TXT-01, văn xuôi thường trực phải xuống dưới trần. */
                        placeholder={coVoNative() ? tr('Not written yet') : tr('Only inside the app')}
                        info={tr('The engine writes engine.log here: four levels, rotated over 5 files × 2 MB. Client photo paths are cut down to the filename and tokens are masked before anything is written.')}
                      />
                      {/* Dòng cỡ chỉ hiện khi ĐO ĐƯỢC: một câu «chưa đo được» là chữ thường trực nói
                          về một thứ không có ở đó — đúng loại chữ mà TXT-01 sinh ra để dọn. */}
                      {logInfo === null ? null : (
                        <p className="text-caption text-ink-soft">
                          {tr('{n} log files · {size} in total', {
                            n: logInfo.soFile, size: formatBytes(logInfo.tongByte),
                          })}
                        </p>
                      )}
                    </div>
                    {/* HỖ TRỢ: mở thư mục log và gom log thành .zip. KHOÁ NGOÀI VỎ NATIVE: cả hai là lệnh
                        Tauri, trong tab trình duyệt chúng ném `invoke is not a function` — một nút mờ
                        kèm lý do nói ra sự thật, một nút bấm không phản ứng thì không. */}
                    <HangBaoTri
                      icon={<FolderOpen />}
                      nhan={tr('Open log folder')}
                      phu={coVoNative() ? tr('Show the folder above in Finder') : tr('Only inside the app')}
                      disabled={!coVoNative()}
                      onClick={() => void openLogsDir().catch(() => undefined)}
                    />
                    <HangBaoTri
                      icon={<PackageOpen />}
                      nhan={logState === 'busy' ? tr('Collecting logs…') : tr('Collect logs to send')}
                      phu={coVoNative()
                        ? tr('Zip engine.log + engine-stderr.log + session files + machine info onto the Desktop — attach that file when reporting a bug')
                        : tr('Only inside the app')}
                      disabled={logState === 'busy' || !coVoNative()}
                      onClick={() => void doBundleLogs()}
                    />
                    {/* CÔNG TẮC LỜI HỎI BÁO CÁO SỰ CỐ (mục 15). Đứng cạnh hai hàng log vì cùng một
                        loại việc — «app này đang ở tình trạng nào» — và vì gói .zip mà nút Gửi của dải
                        báo ghi ra chính là gói của hàng ngay trên. Trạng thái đọc bằng
                        `useSyncExternalStore` chứ không phải `useState`: dải báo cũng ghi vào đúng
                        khoá ấy («Đừng hỏi nữa»), và hai bản sao của một sự thật là hai bản sẽ lệch. */}
                    <HangBaoTri
                      icon={tatHoiSuCo ? <BellOff /> : <BellRing />}
                      nhan={tatHoiSuCo ? tr('Crash report prompt is OFF') : tr('Ask before sending a crash report')}
                      phu={tatHoiSuCo
                        ? tr('The crash report prompt is off. Click to turn it back on — the app still never sends anything by itself, it only asks.')
                        : tr('The app asks “send a report to the developer?” after a crash. Click to turn that prompt off.')}
                      duoi={<Chip tone={tatHoiSuCo ? 'neutral' : 'blue'} size="micro">{tatHoiSuCo ? tr('OFF') : tr('ON')}</Chip>}
                      onClick={() => datTatHoi(!tatHoiSuCo)}
                    />
                    {/* KIỂM BẢN MỚI BẰNG TAY (SH-10 phần 3). Cùng loại việc: «app này đang ở tình
                        trạng nào» — không phải một núm chỉnh ảnh. */}
                    <HangBaoTri
                      icon={<ArrowDownToLine className={updateState === 'busy' ? 'motion-safe:animate-spin' : undefined} />}
                      nhan={updateState === 'busy' ? tr('Asking the server…') : tr('Check for updates')}
                      phu={tr('Ask the server whether a newer SKY Engine exists. One request, nothing is downloaded.')}
                      disabled={updateState === 'busy'}
                      onClick={() => void doCheckUpdate()}
                    />
                    </div>
                    </HubMuc>

                    {/* GIẢI PHÓNG DUNG LƯỢNG — `StorageCard` tự đọc store + gọi Rust/engine, không qua slot.
                        ĐÓNG SẴN và thân CHỈ MOUNT KHI MỞ (giữ lượt quét đĩa nằm im). `<details>` native
                        vẫn mount con khi đóng, nên phải điều khiển `open` và tự quyết việc dựng con. */}
                    <Card padding="md">
                    <Disclosure
                      data-hub-muc="storage"
                      /* Neo của nhóm `cache` trong sổ đăng ký. Sổ nói thẳng nhóm ấy «chỉ HIỂN THỊ,
                         chưa cho vặn — vượt số phiên là rơi xuống vách đá 67 lần chậm hơn». Đúng
                         luật (c): nó cần TRẠNG THÁI + HÀNH ĐỘNG, và `StorageCard` đã có cả hai —
                         dòng «Bộ đệm engine: trần {n} MB · {k} phiên» và nút nhả RAM. */
                      data-hub-nhom="cache"
                      open={openGroups[STORAGE_ID] === true}
                      onToggle={() => toggleGroup(STORAGE_ID)}
                      summary={tr('Free up disk space')}
                    >
                      {openGroups[STORAGE_ID] === true ? (
                        <div className="mt-2" id={`${domId}-storage`}><StorageCard /></div>
                      ) : null}
                    </Disclosure>
                    </Card>
                  </>
                ) : null}

                {/* ═══ SLOT CỦA WORKSPACE — ĐỨNG MỘT CHỖ, TỰ CHIA PHẦN THEO TAB ═══════════════════
                    Ba slot luôn nằm ở CUỐI thẻ, ở mọi tab, để React giữ đúng MỘT instance của mỗi
                    section suốt các lượt đổi tab (state FFmpeg/whisper/yt-dlp không nạp lại). Section
                    đọc tab qua `useHienOTab` và chỉ vẽ phần thuộc tab ấy; tab không có phần nào thì
                    nó rỗng và `empty:hidden` của chính nó không để lại một khe `gap`. Lọc theo
                    workspace vẫn là bốn cờ `coCut/coDownload/coMiniMax/coOverlay` — xem khối PROPS. */}
                {coCut ? cutSlot : null}
                {coDownload ? downloadSlot : null}
                {coMiniMax ? minimaxSlot : null}
              </>
            </div>
          )}
          </HubTabProvider>
        </div>

        {/* --- Trạng thái lưu: nói ra, đừng để người dùng đoán --- */}
        {clamped.length > 0 ? (
          <Callout tone="warn" className="shrink-0">
            <p>{clamped.length === 1
              ? tr('1 value was clamped to its valid range by the engine.')
              : tr('{n} values were clamped to their valid range by the engine.', { n: clamped.length })}</p>
            <p className="mt-1">{clamped.map((knob) => knobLabel(knob, lang)).join(' · ')}</p>
          </Callout>
        ) : null}

        {saveState === 'error' && saveError !== null ? (
          <Callout tone="error" className="shrink-0">
            <p>{tr('The engine did not accept these values. Nothing was written.')}</p>
            <p className="mt-1 text-mono-sm">{saveError}</p>
          </Callout>
        ) : null}

        {saveState === 'saved' ? (
          <Callout tone="neutral" className="shrink-0">
            {tr('Saved. The preview is being rebuilt with the new parameters.')}
          </Callout>
        ) : null}

        {/* --- Chân drawer --- */}
        {closeGuard ? (
          <div className="flex shrink-0 items-center gap-2">
            <span className="min-w-0 flex-1 text-caption text-ink-soft">
              {tr('Unsaved changes to the engine parameters.')}
            </span>
            <Button
              size="sm"
              onClick={() => {
                setCloseGuard(false);
                void load().then(() => onClose());
              }}
            >
              {tr('Discard')}
            </Button>
            <Button size="sm" variant="primary" onClick={() => void save().then(() => onClose())}>
              {tr('Save and close')}
            </Button>
          </div>
        ) : (
          /* ── `flex-wrap`: HÀNG NÀY KHÔNG BAO GIỜ ĐƯỢC ĐẨY MỘT NÚT RA KHỎI CỬA SỔ ──────────────────
             Nhãn nút phá huỷ dài ra ở trạng thái hỏi-lại («Chắc chắn — khôi phục mặc định») và bản dịch
             dài có thể vượt bề ngang chân drawer — tràn là nút «Lưu» nằm ngoài cửa sổ, đúng lúc cần
             nhất. jsdom không chạy layout nên gate jsdom không bắt được (§I-bis mục 16 của
             `docs/BAY-FAST-CUT.md`). Xuống dòng thay vì cắt nhãn: không mất chữ nào, không hằng
             số ngưỡng. Cụm «đã lưu + Lưu» mang `ml-auto` để rơi xuống dòng hai vẫn dán mép phải.
             Ca thường không chạm tới lưới này: hàng chỉ còn ba thứ (bảo trì đã sang tab Hệ thống). */
          <>
          {/* CÂU TRẠNG THÁI ĐỨNG MỘT DÒNG RIÊNG, TRÊN HÀNG NÚT: chen giữa các nút thì nó vừa tranh chỗ
              với nút Lưu vừa tự cắt mình (câu chẩn đoán bị cắt là vô dụng). Không có gì để nói thì
              không chiếm chỗ (mọi nhánh dưới có thể là `null`). */}
          <div className="shrink-0 empty:hidden">
            {restartState === 'ok' ? (
                <span className="min-w-0 truncate text-caption text-ink-soft">{tr('The engine is back on the installed build.')}</span>
              ) : restartState === 'fail' ? (
                <span className="min-w-0 truncate text-caption text-danger">{tr('The engine did not come back — check the log and try again.')}</span>
              ) : restartState === 'export-busy' ? (
                <span className="min-w-0 truncate text-caption text-warn-ink">{tr('An export is running — restarting would kill the batch. Wait for it to finish or cancel it first.')}</span>
              ) : logState === 'busy' ? (
                <span className="min-w-0 truncate text-caption text-ink-soft">{tr('Collecting logs…')}</span>
              ) : typeof logState === 'object' && 'ok' in logState ? (
                <span className="min-w-0 truncate text-caption text-ink-soft" title={logState.ok}>{tr('Logs collected: {p}', { p: logState.ok })}</span>
              ) : typeof logState === 'object' && 'fail' in logState ? (
                <span className="min-w-0 truncate text-caption text-danger">{tr('Could not collect logs — {e}', { e: logState.fail })}</span>
              ) : /* Bốn ngã của lượt kiểm bản mới bấm tay — MỖI ngã một câu. `available` không lặp
                     lại nội dung dải báo mà TRỎ vào nó: hai chỗ cùng nói một tin, chỗ này chỉ nói
                     «có, và nó ở trên kia». */
              updateState === 'busy' ? (
                <span className="min-w-0 truncate text-caption text-ink-soft">{tr('Asking the server…')}</span>
              ) : typeof updateState === 'object' && 'fail' in updateState ? (
                <span className="min-w-0 truncate text-caption text-danger" title={updateState.fail}>{tr('Could not reach the server — {e}', { e: updateState.fail })}</span>
              ) : typeof updateState === 'object' && 'state' in updateState ? (
                <span
                  className={cn(
                    'min-w-0 truncate text-caption',
                    updateState.state === 'available' ? 'text-brand-ink' : 'text-ink-soft',
                  )}
                >
                  {updateState.state === 'available' && updateState.latest
                    ? tr('Version {version} is out ({nhan}) — see the strip at the top of the window.', { nhan: nhanBanMoi(updateState.latest), version: updateState.latest.version })
                    : updateState.state === 'needs-newer-macos' && updateState.latest
                      ? tr('Version {version} is out, but it needs macOS {minMacos} or newer.', { version: updateState.latest.version, minMacos: updateState.latest.minMacos ?? '?' })
                      : updateState.state === 'current'
                        ? tr('You are on the latest build.')
                        : tr('No update location is configured — the app makes no network request (see docs/PHAT-HANH.md).')}
                </span>
              ) : build ? (
                <span className="min-w-0 truncate text-caption text-ink-soft" title={tr('build {b}', { b: build })}>{tr('build {b}', { b: build })}</span>
              ) : null}
          </div>

          {/* `empty:hidden`: ngoài Retouch hàng này KHÔNG có gì (cả «Khôi phục mặc định» lẫn
              «Lưu» đều theo bảng núm), và một div rỗng vẫn ăn một khe `gap-4` của drawer — 16 px
              trắng ở đáy ba Config Hub kia, không ai giải thích được. */}
          <div className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden">
            {/* «Khôi phục mặc định» ghi đúng file tuning của bảng núm — không vẽ bảng núm thì nút này
                xoá thứ người dùng chưa từng thấy. Đi cùng bảng (chỉ hiện ở tab Nâng cao), biến mất
                cùng bảng (cặp với «Lưu»). Thay đổi chưa lưu vẫn được `closeGuard` giữ ở mọi tab. */}
            {hienNum && tabHienTai === 'nangcao' ? (
            <Button
              variant={confirmReset ? 'danger' : 'secondary'}
              icon={<RotateCcw />}
              disabled={schema === null || saveState === 'saving'}
              onClick={() => (confirmReset ? void restoreDefaults() : setConfirmReset(true))}
              onBlur={() => setConfirmReset(false)}
              /* Vì sao nút này tồn tại: một `PUT` thử nghiệm từng ghi `mls_grid=512` vào cấu
                 hình sống và engine chạy chậm gấp bảy lần suốt sau đó, không một lời cảnh báo. */
              title={tr("Delete the tuning file and go back to the engine's own defaults")}
            >
              {confirmReset ? tr('Confirm — restore defaults') : tr('Restore defaults')}
            </Button>
            ) : null}
            {/* Chân chỉ có đúng ba thứ thuộc về CHÂN một hộp thoại: nút phá huỷ của bảng núm, câu
                trạng thái, và cặp «đã lưu + Lưu». Hành động bảo trì là các hàng có tên ở tab Hệ thống. */}
            {/* Cái đệm `<div className="flex-1" />` cũng đi theo. Nó từng đẩy cụm «đã lưu + Lưu»
                sang phải khi câu trạng thái đứng chen ở giữa; `ml-auto` của chính cụm ấy làm đúng
                việc đó rồi. Và nó KHÔNG vô hại: một div luôn có mặt làm hàng không bao giờ `:empty`,
                nên `empty:hidden` ở trên không bao giờ ăn — ba Config Hub không có nút Lưu vẫn
                phải chừa một khe `gap-4` (16 px) cho một hàng cao 0 px. */}
            {/* MỘT CỤM, KHÔNG HAI MẨU RỜI: chip trạng thái và nút Lưu phải xuống dòng CÙNG NHAU —
                tách ra là chip nằm cuối dòng một còn nút Lưu mồ côi ở dòng hai. `ml-auto` giữ cụm
                dán mép phải ở bất kỳ dòng nào nó rơi vào (xem khối `flex-wrap` đầu hàng). */}
            {hienNum && tabHienTai === 'nangcao' ? (
              <div className="ml-auto flex items-center gap-2">
                <SaveIndicator state={saveState} lang={lang} />
                <Button
                  variant="primary"
                  disabled={schema === null || saveState === 'saving' || saveState === 'clean' || saveState === 'saved'}
                  onClick={() => void save()}
                >
                  {tr('Save')}
                </Button>
              </div>
            ) : null}
          </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Chip trạng thái lưu — "đã lưu" phải nhìn thấy được, không chỉ là im lặng. */
function SaveIndicator({ state, lang }: { state: SaveState; lang: Lang }) {
  /* Nhận `lang` qua prop (một subscription i18n duy nhất ở gốc drawer) nên dịch thẳng bằng
     `translate`, không mở thêm hook. */
  const tr = (text: string) => translate(lang, text);
  if (state === 'saving') {
    return (
      <Chip tone="blue" size="micro">
        {tr('SAVING')}
      </Chip>
    );
  }
  if (state === 'saved') {
    return (
      <Chip tone="green" size="micro" icon={<Check />}>
        {tr('SAVED')}
      </Chip>
    );
  }
  if (state === 'dirty') {
    return (
      <Chip tone="amber" size="micro">
        {tr('UNSAVED')}
      </Chip>
    );
  }
  return null;
}

/* ================================================================================================
 * MỘT HÀNG NÚM
 * ============================================================================================== */

interface KnobRowProps {
  knob: TuningKnob;
  value: number | number[];
  ipd: number | null;
  lang: Lang;
  helpOpen: boolean;
  onToggleHelp: () => void;
  onChange: (value: number | number[]) => void;
  /** Mục của núm này trong sổ đăng ký — mô tả tăng/giảm và luật cảnh báo. Vắng = chưa viết. */
  spec?: RegistryParam;
}

/** Lý do một núm bị khoá — xem khối «NÚM CHƯA NỐI» trong `KnobRow`. */
const LY_DO_CHUA_NOI = (tr: (k: string) => string): string =>
  tr('The engine does not read this knob yet — turning it changes nothing in the image. It sits here so wiring it up is a flip, not a rebuild.');

function KnobRow({ knob, value, ipd, lang, helpOpen, onToggleHelp, onChange,
                   spec }: KnobRowProps) {
  /* Như SaveIndicator: `lang` là prop, dịch bằng `translate` — không mở hook trong 84 hàng. */
  const tr = (text: string, vars?: Record<string, string | number>) => translate(lang, text, vars);
  const label = knobLabel(knob, lang);
  const help = knobHelp(knob, lang);
  const decimals = decimalsOf(knob.step);
  const suffix = unitSuffix(knob.unit);
  const atDefault = sameValue(value, knob.default);

  /* Giá trị đang kéo là state CỤC BỘ: mỗi `set()` lên trên là một lượt render của 84 hàng. */
  const [dragging, setDragging] = React.useState<number | null>(null);
  const shown = dragging ?? (typeof value === 'number' ? value : 0);

  const format = (v: number) => `${v.toFixed(decimals)}${suffix}`;

  /* Dòng phụ cho núm theo IPD: `0.045 IPD ≈ 42 px trên ảnh này`. Đây là thứ biến một tỉ lệ
     trừu tượng thành một khoảng cách vặn được — và là lý do một preset chạy đúng trên cả proxy
     1600px lẫn ảnh gốc 5464px. */
  const ipdHint =
    knob.unit === 'ipd' && ipd !== null && typeof value === 'number'
      ? tr('{v} IPD ≈ {px} px on this photo', { v: value.toFixed(decimals), px: Math.round(value * ipd) })
      : null;

  /* Hai núm `_range` là một CẶP có thứ tự. Server chỉ kẹp từng phần tử vào [lo, hi] — nó KHÔNG
     kiểm v[0] <= v[1], nên một dải lộn ngược đi lọt xuống engine và mask da im lặng rỗng. */
  const inverted =
    Array.isArray(value) && value.length === 2 && knob.key.endsWith('_range') && value[0]! > value[1]!;

  /* «Engine chưa đọc núm này» — một câu, một chỗ, dùng cho cả chip lẫn control bị khoá. Hai bản
     chép tay là hai câu sẽ lệch nhau ở lượt sửa sau. */
  const chuaNoi = spec?.wired === false;
  const higher = spec ? (lang === 'en' ? spec.higher_en : spec.higher_vi) : '';
  const lower = spec ? (lang === 'en' ? spec.lower_en : spec.lower_vi) : '';

  /* Luật nào ĐANG chạm. Đánh giá bằng một bảng từ khoá chứ không `eval` một biểu thức: xem ghi
     chú `WarnRule.when` bên `registry.py`. Giá trị đang KÉO được dùng, không phải giá trị đã
     lưu — lời nhắc phải đến trong lúc tay còn trên thanh, không phải sau khi nhả. */
  const activeWarns = React.useMemo(() => {
    if (!spec?.warnings?.length) return [];
    const v = typeof value === 'number' ? (dragging ?? value) : null;
    return spec.warnings.filter((w) => {
      if (w.when === 'inverted') return inverted;
      if (v === null || w.value === undefined || w.value === null) return false;
      switch (w.when) {
        case 'gt': return v > w.value;
        case 'ge': return v >= w.value;
        case 'lt': return v < w.value;
        case 'le': return v <= w.value;
        case 'eq': return v === w.value;
        default: return false;
      }
    });
  }, [spec, value, dragging, inverted]);

  return (
    <div className="relative flex flex-col gap-1.5">
      {/* Chấm 6px trong LỀ của thẻ, không trong dòng chữ: quét mắt xuống 84 hàng là thấy ngay
          mình đã vặn những gì, mà nhãn vẫn thẳng hàng với slider và với tiêu đề nhóm. Chừa chỗ
          sẵn trong dòng thì mọi nhãn bị thụt vào 12px vĩnh viễn; chèn vào khi bẩn thì chữ nhảy. */}
      {!atDefault ? (
        <span className="absolute -left-3 top-2 size-1.5 rounded-full bg-brand" aria-hidden="true" />
      ) : null}

      <div className="flex items-baseline justify-between gap-2">
        <span
          className="min-w-0 truncate text-body text-ink"
          /* Double-click nhãn → về mặc định của chính núm đó. Chuột nhanh hơn nút. */
          onDoubleClick={() => onChange(knob.default)}
          title={atDefault ? label : `${label}${tr(' — double-click to restore the default')}`}
        >
          {label}
        </span>

        <span className="flex shrink-0 items-center gap-1">
          {/* NÚM CHƯA NỐI — nói thẳng ngay trên hàng, không giấu sau dấu hỏi, VÀ KHOÁ control (lý do
              trong `title`): nhãn «không đọc» mà vẫn kéo được là người ta vẫn kéo và lưu một con số vô
              tác dụng. Hiện không núm nào rơi vào nhánh này (`wired` mặc định `True` trong
              `engine/retouch/registry.py`); nhánh giữ lại làm cơ chế nói thật, `check:cchub` canh. */}
          {chuaNoi ? (
            <Chip tone="amber" size="micro" title={LY_DO_CHUA_NOI(tr)}>{tr('NOT WIRED')}</Chip>
          ) : null}
          {typeof value === 'number' ? (
            <span className="text-mono text-ink-soft">{format(shown)}</span>
          ) : null}
          {!atDefault ? (
            <IconButton
              size="sm"
              aria-label={tr('Restore the default for {label}', { label })}
              title={tr('Restore the default ({v})', {
                v: Array.isArray(knob.default)
                  ? knob.default.map((v) => v.toFixed(decimals)).join(' · ')
                  : knob.default.toFixed(decimals),
              })}
              onClick={() => onChange(knob.default)}
            >
              <RotateCcw />
            </IconButton>
          ) : null}
          {help ? (
            <IconButton
              size="sm"
              variant={helpOpen ? 'primary' : 'ghost'}
              aria-label={tr('What {label} does', { label })}
              aria-expanded={helpOpen}
              onClick={onToggleHelp}
            >
              <HelpCircle />
            </IconButton>
          ) : null}
        </span>
      </div>

      {typeof value === 'number' ? (
        <Slider
          /* min/max/step ĐẾN TỪ SCHEMA — đây đúng là trường hợp ngoại lệ mà `Slider` mở ba prop
             đó ra cho: giá trị MIỀN từ backend lúc chạy, không phải kích thước ai đó đoán. */
          min={knob.min}
          max={knob.max}
          step={knob.step}
          value={shown}
          hideValue
          aria-label={label}
          disabled={chuaNoi}
          title={chuaNoi ? LY_DO_CHUA_NOI(tr) : undefined}
          onChange={setDragging}
          onCommit={(next) => {
            setDragging(null);
            onChange(next);
          }}
        />
      ) : (
        /* `kind: "list"` — N ô số nằm ngang, N = độ dài mặc định. Cùng min/max/step cho mọi ô. */
        <div className="flex items-center gap-2">
          {value.map((item, index) => (
            <input
              key={index}
              type="number"
              className={NUMBER_INPUT}
              value={item}
              min={knob.min}
              max={knob.max}
              step={knob.step}
              aria-label={tr('{label} — value {i} of {n}', { label, i: index + 1, n: value.length })}
              onChange={(event) => {
                const next = Number(event.currentTarget.value);
                if (!Number.isFinite(next)) return;
                const copy = [...value];
                copy[index] = next;
                onChange(copy);
              }}
            />
          ))}
        </div>
      )}

      {/* CẢNH BÁO — CHỈ NHẮC, vẫn cho lưu. Hiện NGAY khi giá trị chạm vùng nguy hiểm, không đợi bấm
          dấu hỏi: lời nhắc phải đến lúc người ta vừa vặn tới đó. */}
      {activeWarns.map((w, i) => (
        <Callout key={i} tone={w.level === 'danger' ? 'error' : 'warn'}>
          {lang === 'en' ? w.msg_en : w.msg_vi}
        </Callout>
      ))}

      {inverted && activeWarns.length === 0 ? <Callout tone="warn">{tr('The low bound is above the high bound. The engine clamps each number into its own range but never reorders the pair, so this leaves the skin mask empty.')}</Callout> : null}

      {ipdHint !== null ? <p className="text-caption text-ink-soft">{ipdHint}</p> : null}

      {/* `help` in NGUYÊN VĂN từ schema. Nhiều núm có 2–3 dòng và đó là CHỦ ĐÍCH: đây là bảng
          cho người dựng preset, không phải cho người chỉnh ảnh. */}
      {/* MÔ TẢ HAI CHIỀU — «tăng lên thì sao / giảm xuống thì sao». Chỉ hiện khi bấm dấu hỏi: đổ
          sẵn ra màn hình thì mọi hàng × ba đoạn chữ thành một bức tường. */}
      {helpOpen && (higher || lower) ? (
        <div className="flex flex-col gap-0.5">
          {higher ? (
            <p className="text-caption text-ink-soft">
              <span className="text-ink-mute">{tr('Higher: ')}</span>{higher}
            </p>
          ) : null}
          {lower ? (
            <p className="text-caption text-ink-soft">
              <span className="text-ink-mute">{tr('Lower: ')}</span>{lower}
            </p>
          ) : null}
        </div>
      ) : null}

      {helpOpen && help ? <p className="text-caption text-ink-soft">{help}</p> : null}
    </div>
  );
}
