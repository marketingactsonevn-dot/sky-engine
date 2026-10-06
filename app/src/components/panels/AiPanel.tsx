/**
 * TAB AI — GIAO DIỆN. **MỌI THỨ TRONG TAB NÀY CHẠY TẠI MÁY.**
 *
 * ============================================================================================
 * 31/08 — HAI ĐƯỜNG DỊCH VỤ NGOÀI ĐÃ BỊ GỠ. ĐỪNG DỰNG LẠI CHÚNG.
 * ============================================================================================
 * Lệnh Đại ca 31/08: tab AI không giữ đường AI API bên ngoài nữa. Tab này từng có BỐN đường; hai
 * trong bốn đi ra khỏi máy («Mẫu ảnh» → dịch vụ mạng tiêu tín dụng; «Câu lệnh» → một máy chủ
 * nội bộ chưa bao giờ có địa chỉ) và cả hai nay đã ra khỏi cây. Một đường chết để lại trong giao
 * diện là một lời hứa app không giữ được. Gate `check:ai:noimay` canh phía JS để không ai nối lại.
 *
 * ============================================================================================
 * HAI ĐƯỜNG CÒN LẠI — CẢ HAI CHẠY TẠI MÁY, KHÔNG MỘT BYTE RỜI MÁY
 * (+ HM-AI-18: nhóm thứ ba «Clip động» chỉ GIAO ảnh cho MiniMax — cũng chạy tại máy.)
 * ============================================================================================
 *   · «Sinh ảnh»    — `sd-cli` (stable-diffusion.cpp, MIT) đóng kèm như một sidecar, y hệt lệ
 *                     của ffmpeg / yt-dlp / whisper-cli. Trọng số FLUX.2-klein-4B nằm trên đĩa.
 *   · «Xoá vật thể» — LaMa ONNX đóng kèm, chạy qua engine Python tại `127.0.0.1`.
 *
 * Đó là một ĐIỂM BÁN HÀNG, không phải một chi tiết kỹ thuật: ảnh cưới của khách không rời máy,
 * không tài khoản, không tín dụng, không mạng. Chip «Chạy tại máy» ở header nhóm đầu nói đúng câu
 * ấy — và nó chỉ được phép đứng đó chừng nào câu ấy còn đúng.
 *
 * ============================================================================================
 * 04/09 — DỰNG LẠI TRÊN `Group` (chuẩn hoá UX/UI §11)
 * ============================================================================================
 *   · Hai nhóm gập được «Sinh ảnh» · «Xoá vật thể», cùng `SectionHeader` với mọi tab khác —
 *     không còn hàng tiêu đề «AI» trùng với tên tab trên Rail.
 *   · ⛔ NHÓM «THƯ VIỆN» ĐÃ GỠ HẲN (chiều 04/09, lệnh Đại ca sau khi xem bản 2.0: «bỏ luôn mục
 *     Library và xoá toàn bộ code về phần đó, chứ không ẩn»). Cửa duyệt, khối `library*` trong
 *     `lib/api.ts`, module + cụm route bên engine, khoá i18n riêng — đi cùng lượt. Không dựng lại.
 *   · Khổ ảnh ghi TỈ LỆ mono (`1:1` `3:4` `4:3` `9:16`) thay cho bốn chữ Square/Portrait/…: ở
 *     cột panel hẹp chữ «Story» tràn khỏi ô (Đại ca chụp được trên bản 2.0). Xem `KHO_PRESETS`.
 *   · Bảng `STR` hai bản ngữ đã DỜI vào `lib/i18n.retouch.ts`: chuỗi nguồn tiếng Anh, `t()` như
 *     cả app, `check:i18n` canh bản VI thay cho kiểu `Strings` cũ.
 *   · Nút tải trọng số KHÔNG còn ở đây — tải/xoá/dời model chỉ ở Trung tâm cấu hình (§5.4).
 *     Thiếu model thì tab nói thiếu gì và có một nút mở đúng chỗ đó.
 *   · Steps / Bám câu lệnh là `SliderRow` của bảng (chấm «?» từ `info`), nên nút Đặt lại của nhóm
 *     đưa chúng về mặc định của `SDCPP_DEFAULTS` — cùng một mảng mặc định với Trung tâm cấu hình.
 *
 * PANEL NÀY KHÔNG BIẾT STORE cho tham số: ảnh đang mở, cái cọ, đường nạp file vào dải phim đều
 * do vỏ app bơm xuống qua props. Ngoại lệ DUY NHẤT là `setControlCenterOpen` — trạng thái PHIÊN
 * (drawer đang mở hay không), không phải một trường tham số, cùng lẽ với `BrushBar` ở Group.tsx.
 */
import React from 'react';
import { useNhipKhiHien } from '../../hooks/useNhipKhiHien';
import {
  AlertTriangle, Check, Clapperboard, Dices, Eraser, Image as ImageIcon, Loader2, Paintbrush,
  MousePointerClick, RectangleHorizontal, RectangleVertical, Save, ScanSearch, Smartphone, Square,
  TextSearch, Trash2,
} from 'lucide-react';

import { Button, Callout, Chip, Divider, Field, Input, ListRow, ProgressBar, SegmentedControl, Slider } from '../ui';
import { INPUT_KHUNG } from '../ui/Input';
import { cn } from '../ui/cn';
import { pickEngineText, useLang, useT, type TFunction } from '../../lib/i18n';
import { useStore } from '../../store/useStore';
/* LỐI XOÁ VẬT THỂ (mũi A1, 31/08) — phần THUẦN ở `lib/aiErase.ts`, các cửa ra thế giới ở
   `lib/aiEraseCua.ts`. Panel chỉ vẽ và bấm; nó KHÔNG tự dựng mặt nạ, không tự `invoke`. */
import {
  boKetQua, boVatThe, canhRender, chayXoa, chonVatThe, datHopDo, datHoverVatThe, datLapSam,
  demNetTay, docChamSam, docHopDo, docNet, doiAnh, donGiaTu, giuKetQua, gotMatNa, hopBao, hutCham,
  huyXoa, idVatThe, netTuDai, netTuHop, tronHopDo, uocLuong, useAiEraseState, useAiEraseStrokes,
  useHopDo, useVatTheChon, xoaNet, xongPhienSam,
  type HopDo, type KhoKhung,
} from '../../lib/aiErase';
import { cuaGhiThat, cuaThat } from '../../lib/aiEraseCua';
/* ĐƯỜNG «SINH ẢNH» (mũi A5, 31/08) — chạy TẠI MÁY bằng `sd-cli` đóng kèm. Phần thuần ở
   `lib/sdcpp/{tiendo,soChay}.ts`, cửa `invoke`/`listen` ở `lib/sdcpp/cuaSinhAnh.ts`. */
import {
  boAnhSinh, huySinhAnh, khoSanSang, luuAnhSinh, maLoi, sinhAnh, type CuaKhoGoc, type KhoSanSang,
} from '../../lib/sdcpp/cuaSinhAnh';
import type { ImageInputMode } from '../../lib/sdcpp/imageInput';
import type { TrangThaiTienDo } from '../../lib/sdcpp/tiendo';
import { datAn } from '../../lib/tienTrinhNen';
import {
  docSdcppDefaults, ghiSdcppDefaults, SDCPP_DEFAULTS, SDCPP_SETTINGS_EVENT, type SdcppDefaults,
} from '../../lib/sdcpp/settings';
import { HEAL_OBJECT_FEATURE } from '../../lib/healTools';
/* CẦU SANG MINIMAX (HM-AI-18) — tầng `lib`, KHÔNG import `src/minimax/**`. */
import { moAnhTrongMiniMax, type CuaXuatKhungDau, type MaLoiMoTrongMiniMax } from '../../lib/moTrongMiniMax';
import { isDesktop } from '../../lib/pick';
import {
  cancelGround, detectObjects, detectStatus, engineFeatures, groundObjects, groundStatus,
  segmentAt, segmentStatus,
  type SegmentPoint, type SegmentResult,
} from '../../lib/api';
import { fetchHealCost } from '../../lib/healCost';
import { Group } from './Group';
import type { GroupDef, PanelContext, PanelProps, RowDef } from './Group';

/* ══════════════════════════════════════════════════════════════════════════════════════════
   MẢNH DÙNG LẠI
   ══════════════════════════════════════════════════════════════════════════════════════════ */

/** Nhóm chỉ có hàng tự vẽ, không đọc/ghi tham số nào — một ctx câm, dựng đúng một lần. */
const CTX_CAM: PanelContext = { get: () => undefined, set: () => {} };

/** Textarea prompt — cùng khung với `Input` (viền hairline, focus brand), thêm chiều cao co giãn. */
const TEXTAREA = cn(INPUT_KHUNG, 'resize-y px-3 py-2 text-body');

/* ══════════════════════════════════════════════════════════════════════════════════════════
   THIRD PATH · OBJECT REMOVAL
   ══════════════════════════════════════════════════════════════════════════════════════════

   ĐÂY LÀ MỘT **LỐI VÀO**, KHÔNG PHẢI MỘT BACKEND MỚI. Bộ vá đã chạy trong app từ đợt 6 · V4:
   LaMa ONNX 208 MB đóng kèm, `healing.MODES` có `'ai'`/`'nen'`, vùng lớn tự đi đường Ô. Cái
   duy nhất chưa có là một chỗ để Đại ca **quét cọ rồi bấm một nút** ngay trong tab AI, và một
   **đường ghi kết quả ra đĩa**. Lý do đầy đủ + bằng chứng từng lớp: đầu `lib/aiErase.ts`.

   BA THỨ ĐƯỜNG NÀY KHÔNG CÓ, VÀ KHÔNG PHẢI VÌ QUÊN:
     · không thẻ trạng thái máy chủ — nó chạy tại máy, không ra mạng một byte;
     · không hàng đợi — một lượt một lúc, vì một lượt đã chiếm trọn engine;
     · không «chọn bản» — LaMa cho ra một kết quả tất định, không có bốn bản để chọn.
*/

/** Vỏ app bơm xuống: ảnh đang mở, cọ, và đường nạp file vừa ghi vào dải phim. */
export interface AiErasePort {
  /** `Photo.path` — engine đọc file này. `null` = chưa mở ảnh nào. */
  photoPath: string | null;
  /** Snapshot factory captures photo identity and current Retouch parameters synchronously. */
  captureImageInput?: (fullFrame: boolean, edge: number) => () => Promise<Blob>;
  /** HM-AI-09 · «Khổ gốc»: hai cửa engine đã chốt ảnh + params lúc bấm. Vắng ⇒ lựa chọn khoá. */
  captureKhoGoc?: () => CuaKhoGoc;
  /** HM-AI-18 · «Clip động»: cửa xuất khung đầu F2V, đã chốt ảnh + params lúc bấm. Vắng ⇒ nút khoá. */
  captureKhungDauF2V?: () => CuaXuatKhungDau;
  onImageFullFrame?: (on: boolean) => void;
  photoName: string | null;
  /** Khổ THẬT của file. Thiếu một trong hai thì không tính được mặt nạ ra pixel — nút khoá. */
  width: number | null;
  height: number | null;
  /** Ảnh nhỏ 160 px của dải phim (`Photo.thumbUrl`) — ô ảnh trong danh sách vật thể cắt từ đây. */
  thumbUrl: string | null;
  /** Đang cầm cọ AI hay không (`useToolStore.maskGroup === AI_ERASE_GROUP`). */
  holding: boolean;
  onHold(on: boolean): void;
  /**
   * CỠ CỌ — tỉ lệ cạnh dài (`useToolStore.maskRadius`), cùng con số mà `MaskOverlay` nhận.
   *
   * Đi qua port chứ không đọc store: panel này cố ý KHÔNG biết store cho tham số. Và nó dùng
   * lại ĐÚNG cây cọ đang có — phím `[` `]` vẫn đổi cùng giá trị này, nên thanh trượt và bàn
   * phím không bao giờ nói hai con số khác nhau.
   */
  radius: number;
  onRadius(r: number): void;
  /** Khoảng hợp lệ của cỡ cọ, do store cầm (`MASK_RADIUS_MIN`/`MAX`) — không chép hằng vào UI. */
  radiusMin: number;
  radiusMax: number;
  /** File THẬT vừa ghi — vỏ app nạp vào dải phim (`store.addPhotos`). */
  onKept(path: string): void;
}

/** Cạnh ô ảnh trong danh sách vật thể, px — cùng cỡ icon 16 của `ListRow` nhưng là ẢNH nên
 *  lấy 24: một mảnh ảnh 16 px không nhận ra được gì. */
const O_ANH_PX = 24;

/**
 * Ô ẢNH của một vật thể — cắt ĐÚNG hộp từ ảnh nhỏ 160 px của dải phim (`Photo.thumbUrl`), bằng
 * CSS `background-size/position`, không tải thêm byte nào. Chưa có ảnh nhỏ (hoặc chưa biết khổ
 * ảnh) thì vẽ một sơ đồ: khung ảnh + hộp ở đúng vị trí — vẫn nói được «vật này ở đâu».
 */
function OAnhVat({
  hop, kho, thumbUrl,
}: { hop: readonly [number, number, number, number]; kho: KhoKhung | null; thumbUrl: string | null }) {
  const [x, y, w, h] = hop;
  if (thumbUrl && kho && w > 0 && h > 0) {
    const tyLe = kho.w / kho.h;
    /* Phóng để cạnh DÀI của hộp vừa khít ô (giữ tỉ lệ ảnh), rồi dời tâm hộp về tâm ô. */
    const bgW = O_ANH_PX / Math.max(w, h / tyLe);
    const bgH = bgW / tyLe;
    return (
      <span
        className="block shrink-0 rounded-nub bg-sunken"
        style={{
          width: O_ANH_PX,
          height: O_ANH_PX,
          backgroundImage: `url(${thumbUrl})`,
          backgroundRepeat: 'no-repeat',
          backgroundSize: `${bgW}px ${bgH}px`,
          backgroundPosition: `${O_ANH_PX / 2 - (x + w / 2) * bgW}px ${O_ANH_PX / 2 - (y + h / 2) * bgH}px`,
        }}
        aria-hidden="true"
      />
    );
  }
  return (
    <svg width={O_ANH_PX} height={O_ANH_PX} viewBox="0 0 24 24" className="shrink-0 text-brand" aria-hidden="true">
      <rect x={0.5} y={0.5} width={23} height={23} rx={3} fill="none" stroke="var(--color-hairline)" />
      <rect x={1 + x * 22} y={1 + y * 22} width={Math.max(2, w * 22)} height={Math.max(2, h * 22)} rx={1} fill="currentColor" opacity={0.7} />
    </svg>
  );
}

function EraseBody({
  t, port, onAiPreview,
}: {
  t: TFunction;
  port: AiErasePort | null;
  onAiPreview?: (url: string | null) => void;
}) {
  const st = useAiEraseState();
  const net = useAiEraseStrokes();
  const lang = useLang();

  /**
   * CỜ NĂNG LỰC — nút phải khoá khi engine chưa có đường Ô của V4.
   *
   * `null` = chưa hỏi xong. Trong lúc ấy nút vẫn khoá: mời bấm một nút mà ta chưa biết engine
   * có làm nổi không là mời người dùng đi vào đúng cái ca «vá được phần giữa rồi im lặng».
   * Nuốt lỗi thành `false` chứ không ném: engine chưa lên là một trạng thái bình thường của
   * app này, không phải một màn hình đỏ.
   */
  const [coNen, setCoNen] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    let song = true;
    void engineFeatures()
      .then((f) => { if (song) setCoNen(f.includes(HEAL_OBJECT_FEATURE)); })
      .catch(() => { if (song) setCoNen(false); });
    return () => { song = false; };
  }, []);

  /* Đơn giá một lượt LaMa — hỏi ENGINE, không chép hằng số vào giao diện (`lib/healCost.ts`).
     Hỏi lại sau mỗi lượt chạy xong vì engine lúc đó đã nạp model và đã có `last_ai_ms` thật. */
  const [gia, setGia] = React.useState<{ gia: number | null; nap: number }>({ gia: null, nap: 0 });
  React.useEffect(() => {
    let song = true;
    void fetchHealCost().then((c) => { if (song) setGia(donGiaTu(c)); });
    return () => { song = false; };
  }, [st.pha]);

  /* ── DÒ VẬT THỂ (04/09) — điền sẵn mặt nạ thay vì bắt quét cọ kín một người lạ ────────────
     Hai cửa PHẢI cùng mở thì nút mới mọc, và đó là hai câu hỏi KHÁC NHAU (cùng lệ hộp thoại
     Xuất với `upscale`):
       · cờ `'detect'` ở `/health.features` — «engine BIẾT LÀM»; engine cũ hơn bản này trả 404
         cho `/detect`, và một nút luôn ra lỗi đỏ thì tệ hơn một nút không có;
       · `GET /detect.sanSang` — «TRỌNG SỐ đã có trên đĩa»; nó nằm ở kho chung ngoài bản cài và
         Trung tâm cấu hình xoá được ngay trong cùng phiên.
     `null` = chưa hỏi xong ⇒ chưa vẽ gì. Nuốt lỗi thành `false`: engine chưa lên là trạng thái
     bình thường của app này, không phải một màn hình đỏ. */
  const [coDo, setCoDo] = React.useState<boolean | null>(null);
  const [thieuTrongSo, setThieuTrongSo] = React.useState(false);
  /* CHỈ ĐỂ CHỌN (SAM 2.1, 04/09 chiều) — cùng HAI CỬA với «Dò vật thể» ngay trên, nhưng là hai
     model khác nhau nằm ở hai kho khác nhau: Đại ca tải cái này mà chưa tải cái kia là chuyện
     bình thường, nên hai cờ phải hỏi riêng chứ không gộp một. */
  const [coChon, setCoChon] = React.useState<boolean | null>(null);
  const [thieuSam, setThieuSam] = React.useState(false);
  /* DÒ THEO MÔ TẢ (Grounding DINO, 05/09) — nửa còn thiếu của «Dò vật thể»: 80 lớp COCO không
     có «cái kính», «micro», «bàn tay». Cùng HAI CỬA (cờ `ground` + hai file trọng số), hỏi riêng
     vì kho riêng: Đại ca tải cái này mà chưa tải YOLOX là chuyện bình thường. `duBaoMs` là con số
     engine dự báo cho một lượt (đã cộng phí nạp) — thanh tiến trình vẽ theo nó, vì một lượt ORT
     là một khối không báo tiến độ giữa chừng. */
  const [coMoTa, setCoMoTa] = React.useState<boolean | null>(null);
  const [thieuGdino, setThieuGdino] = React.useState(false);
  const [duBaoMs, setDuBaoMs] = React.useState(3_300);
  /* Mỗi cụm gõ thêm là một lượt model riêng bên engine (đo: ghép chung một câu làm điểm tụt và
     phụ thuộc thứ tự — xem `retouch/ground.py`), nên dự báo tổng = một cụm + (K−1) × msMoiCum. */
  const [msMoiCum, setMsMoiCum] = React.useState(1_900);
  React.useEffect(() => {
    let song = true;
    void (async () => {
      let co: string[] = [];
      try {
        co = await engineFeatures();
      } catch {
        if (song) {
          setCoDo(false); setThieuTrongSo(false); setCoChon(false); setThieuSam(false);
          setCoMoTa(false); setThieuGdino(false);
        }
        return;
      }
      if (!co.includes('detect')) {
        if (song) { setCoDo(false); setThieuTrongSo(false); }
      } else {
        try {
          const tt = await detectStatus();
          if (song) { setCoDo(tt.sanSang); setThieuTrongSo(!tt.sanSang); }
        } catch { if (song) { setCoDo(false); setThieuTrongSo(false); } }
      }
      if (!co.includes('ground')) {
        if (song) { setCoMoTa(false); setThieuGdino(false); }
      } else {
        try {
          const tt = await groundStatus();
          if (song) {
            setCoMoTa(tt.sanSang); setThieuGdino(!tt.sanSang);
            setDuBaoMs(tt.msDuBao); setMsMoiCum(tt.msMoiCum);
          }
        } catch { if (song) { setCoMoTa(false); setThieuGdino(false); } }
      }
      if (!co.includes('segment')) {
        if (song) { setCoChon(false); setThieuSam(false); }
        return;
      }
      try {
        const tt = await segmentStatus();
        if (song) { setCoChon(tt.sanSang); setThieuSam(!tt.sanSang); }
      } catch { if (song) { setCoChon(false); setThieuSam(false); } }
    })();
    return () => { song = false; };
  }, []);

  /* DANH SÁCH HỘP + VẬT THỂ ĐANG CHỌN sống ở `lib/aiErase.ts` tầng module, khoá theo ẢNH (05/09,
     §1.4): panel bị gỡ khỏi cây mỗi lần rời tab AI, và một danh sách quên mất mình trong khi
     mặt nạ của nó còn trên canvas là ba nơi lệch nhau. Đổi ảnh thì `docHopDo(ảnh mới)` tự ra
     `null` — không phải dọn tay như bản trước. */
  const hop = useHopDo(port?.photoPath ?? null);
  const vatThe = useVatTheChon();
  const [dangDo, setDangDo] = React.useState(false);
  const [loiDo, setLoiDo] = React.useState<string | null>(null);
  /** Vật thể đang chờ SAM trả mặt nạ (id) — dòng ấy hiện vòng xoay, không bấm được. */
  const [dangChonVat, setDangChonVat] = React.useState<string | null>(null);
  /* Kết quả chọn vùng gần nhất — giữ để vẽ hai nút «Rộng hơn/Hẹp hơn» và để nói số. Sổ THẬT
     (đám chấm đã chỉ + phần nét nào do SAM lấp) sống ở `lib/aiErase.ts` tầng module, vì panel
     này bị gỡ khỏi cây mỗi lần Đại ca rời tab AI. */
  const [ketChon, setKetChon] = React.useState<SegmentResult | null>(null);
  const [dangChon, setDangChon] = React.useState(false);
  const [loiChon, setLoiChon] = React.useState<string | null>(null);
  /* Ảnh đang mở, đọc được từ trong một promise đã bay: SAM trả về sau khi Đại ca đã đổi ảnh
     thì mặt nạ ấy thuộc về ảnh cũ — vứt, không đổ vào sổ. */
  const anhHienTai = React.useRef(port?.photoPath ?? null);
  anhHienTai.current = port?.photoPath ?? null;

  React.useEffect(() => {
    setLoiDo(null);
    setDangChonVat(null);
    setKetChon(null);
    setLoiChon(null);
  }, [port?.photoPath]);
  /* Rời tab giữa lúc đang rê một dòng: canvas không được giữ mãi cái hộp nét đứt. */
  React.useEffect(() => () => datHoverVatThe(null), []);

  /* MỘT VẬT MANG KHỔ ẢNH, GIỮ NGUYÊN THAM CHIẾU (12/09, lượt dựng cổng `check:lint`). Bản cũ
     dựng object mới ở MỖI lượt render, nên bốn `useMemo`/`useCallback` bên dưới đều phải kê
     `kho?.w`/`kho?.h` trong mảng phụ thuộc trong khi thân chúng đọc cả `kho` — mảng phụ thuộc
     nói một đằng, thân hàm đọc một nẻo, và không luật nào kiểm được cái khoảng cách ấy. Nay khổ
     ảnh chỉ đổi tham chiếu khi hai con số thật sự đổi, nên cả bốn chỗ kê ĐÚNG cái chúng đọc và
     tác dụng ghi nhớ giữ nguyên y như cũ. */
  const khoW = port?.width ?? 0;
  const khoH = port?.height ?? 0;
  const kho = React.useMemo(() => (khoW && khoH ? { w: khoW, h: khoH } : null), [khoW, khoH]);
  const uoc = React.useMemo(() => {
    if (!kho) return uocLuong(null, null);
    return uocLuong(hopBao(gotMatNa(net, kho), kho), gia.gia, gia.nap);
  }, [net, kho, gia.gia, gia.nap]);

  /* ĐỔI ẢNH THÌ NÉT CŨ PHẢI ĐI THEO — `points` chuẩn hoá 0..1 nên mặt nạ của ảnh A vẫn «hợp lệ»
     trên ảnh B và sẽ vá đúng một vùng chẳng có gì. Đặt ở effect chứ không ở lúc render vì nó có
     tác dụng phụ (xoá bản tạm trên đĩa). Xem `doiAnh` bên `lib/aiErase.ts`. */
  React.useEffect(() => {
    doiAnh(port?.photoPath ?? null, cuaGhiThat);
  }, [port?.photoPath]);

  /* Kết quả lên khung xem, và biến mất cùng nó. Một sợi dây, đi một chiều.

     GỌI QUA Ô REF (12/09): `onAiPreview` là hàm mũi tên dựng THẲNG trong JSX của `App.tsx`, tức
     danh tính mới ở mỗi lượt render của App. Kê nó vào mảng phụ thuộc theo đúng chữ của luật là
     effect nổ lại mỗi lượt render, mà thân nó gọi `setAiPreview({...})` với một object MỚI —
     tức một vòng render vô tận. Ô ref cho effect luôn gọi bản MỚI NHẤT của cửa mà vẫn chỉ nổ
     khi cái nó thật sự canh (đường ảnh kết quả) đổi. */
  const cuaXemTruocRef = React.useRef(onAiPreview);
  cuaXemTruocRef.current = onAiPreview;
  React.useEffect(() => {
    cuaXemTruocRef.current?.(st.ketQua?.url ?? null);
  }, [st.ketQua?.url]);

  const dangChayLuot = st.pha === 'dungmask' || st.pha === 'dangve' || st.pha === 'hacanh';
  const coNet = net.some((x) => !x.erase && x.points.length >= 2);
  const chayDuoc = Boolean(port?.photoPath && kho) && coNet && coNen === true && !dangChayLuot;
  /* NÚT XOÁ NÓI RÕ SẼ XOÁ GÌ (05/09, §1.4 mục 5): «1 vật thể · Điện thoại · 2 nét cọ». Đếm từ
     cùng sổ nét mà `chayXoa` đọc — không phải một phép đếm riêng của màn hình. */
  const soNetTay = demNetTay(net);
  const seXoa = React.useMemo(() => {
    const phan: string[] = [];
    if (vatThe.length > 0) {
      const ten = vatThe.map((v) => pickEngineText(lang, v.hop.lopVi, v.hop.lop));
      phan.push(t('{n} object(s)', { n: vatThe.length }));
      phan.push(ten.slice(0, 3).join(', ') + (ten.length > 3 ? ` +${ten.length - 3}` : ''));
    }
    if (soNetTay > 0) phan.push(t('{n} brush strokes', { n: soNetTay }));
    return phan.length > 0 ? phan.join(' · ') : null;
  }, [vatThe, soNetTay, lang, t]);

  const chay = React.useCallback(() => {
    if (!port?.photoPath || !kho) return;
    void chayXoa(
      { duongGoc: port.photoPath, strokes: net, kho, maxSize: canhRender(kho) },
      cuaThat,
    );
  }, [port?.photoPath, kho, net]);

  /* Dò: một lượt CHẶN ~0,1 giây (đo 04/09: 45–110 ms kể cả ảnh 45 MP). Không có nút Huỷ, và đó
     là câu trả lời đúng cho một việc ngắn hơn thời gian người ta kịp với tới nút — thêm một nút
     Huỷ ở đây là thêm một đường huỷ nữa phải nuôi cho thứ không ai bấm kịp. */
  const doVatThe = React.useCallback(() => {
    if (!port?.photoPath) return;
    const anh = port.photoPath;
    setDangDo(true);
    setLoiDo(null);
    void detectObjects(anh)
      // TRỘN, không thay: hộp theo mô tả (nếu có) ở lại — hai nút là hai nguồn của MỘT danh sách.
      .then((r) => { datHopDo(anh, tronHopDo(docHopDo(anh), r.hop, false)); })
      .catch((e: unknown) => {
        const ma = (e as { status?: number })?.status;
        const conLai = tronHopDo(docHopDo(anh), [], false);
        datHopDo(anh, conLai.length > 0 ? conLai : null);
        // 409 = engine nói thẳng «chưa có trọng số». Trạng thái ấy đổi được ngay trong phiên
        // (Đại ca vừa xoá model trong Config Hub), nên cập nhật luôn cửa thứ hai thay vì để
        // nút sáng mà bấm cái nào cũng đỏ.
        if (ma === 409) { setCoDo(false); setThieuTrongSo(true); setLoiDo(null); }
        else setLoiDo(typeof e === 'string' ? e : (e as Error)?.message ?? String(e));
      })
      .finally(() => { setDangDo(false); });
  }, [port?.photoPath]);

  /* ── TÌM THEO MÔ TẢ (05/09) — gõ «kính, micro, bàn tay» ⇒ hộp, đổ vào CÙNG danh sách ──────
     Một lượt ~1,2 s + 0,45 s nạp lần đầu (đo 05/09) — đủ dài để một cú Huỷ có nghĩa, nên KHÁC
     «Dò vật thể» ở trên: có thanh tiến trình theo thời gian dự báo và có nút Huỷ, và cú Huỷ ấy
     cắt THẬT giữa lượt bên engine (`DELETE /ground` bật `RunOptions.terminate`), không chỉ thôi
     chờ. Kết quả trộn vào danh sách bằng `tronHopDo(…, true)`: hộp YOLOX ở lại, hộp của câu cũ
     rút ra — gõ câu mới là thay câu cũ, không chồng thêm. */
  const [moTa, setMoTa] = React.useState('');
  const [dangTim, setDangTim] = React.useState(false);
  const [loiTim, setLoiTim] = React.useState<string | null>(null);
  const [ketTim, setKetTim] = React.useState<{ q: string; n: number } | null>(null);
  const [tienDoTim, setTienDoTim] = React.useState(0);
  const idMoTa = React.useId();
  React.useEffect(() => { setKetTim(null); setLoiTim(null); }, [port?.photoPath]);
  /* Số cụm trong câu — cùng cách tách với `ground.tach_cum` (chấm, phẩy, chấm phẩy, gạch đứng). */
  const soCum = React.useMemo(
    () => Math.max(1, moTa.split(/[.,;|\n]/).filter((s) => s.trim().length > 0).length),
    [moTa],
  );
  const duBaoTong = duBaoMs + (soCum - 1) * msMoiCum;
  const t0Tim = React.useRef(0);
  React.useEffect(() => {
    if (!dangTim) { setTienDoTim(0); return; }
    t0Tim.current = performance.now();
  }, [dangTim]);
  /* NHỊP CHỈ ĐỂ VẼ ⇒ NGỦ KHI BỊ CHE (§A-13, 12/09). Thanh này là một ƯỚC theo đồng hồ, không
     phải tiến độ thật từ engine — lượt `groundObjects` vẫn chạy nguyên vẹn khi cửa sổ bị che, và
     lúc hiện lại thanh nhảy thẳng tới đúng vị trí vì nó tính từ mốc `t0Tim` tuyệt đối. */
  useNhipKhiHien(() => {
    // Kẹp ở 95 %: thanh không được về 100 trước khi engine trả lời — 100 % là lời hứa «xong».
    setTienDoTim(Math.min(95, ((performance.now() - t0Tim.current) / Math.max(500, duBaoTong)) * 100));
  }, dangTim, { msHien: 100 });

  const timTheoMoTa = React.useCallback(() => {
    if (!port?.photoPath) return;
    const anh = port.photoPath;
    const cau = moTa.trim();
    if (!cau) return;
    setDangTim(true);
    setLoiTim(null);
    setKetTim(null);
    void groundObjects(anh, cau)
      .then((r) => {
        if (anhHienTai.current !== anh) return;
        datHopDo(anh, tronHopDo(docHopDo(anh), r.hop, true));
        setKetTim({ q: cau, n: r.hop.length });
        // Lượt sau không còn phí nạp — dự báo theo số đo THẬT của chính lượt này, chia đều cho
        // số cụm engine đã chạy (mỗi cụm một lượt).
        const moiCum = r.ms / Math.max(1, r.cum.length);
        setDuBaoMs(Math.max(500, moiCum * 1.15));
        setMsMoiCum(Math.max(500, moiCum * 1.15));
      })
      .catch((e: unknown) => {
        if (anhHienTai.current !== anh) return;
        const ma = (e as { status?: number })?.status;
        if (ma === 409) { setCoMoTa(false); setThieuGdino(true); setLoiTim(null); }
        else if (ma === 499) setLoiTim(null);          // Huỷ là do mình bấm — không phải lỗi
        else setLoiTim(typeof e === 'string' ? e : (e as Error)?.message ?? String(e));
      })
      .finally(() => { setDangTim(false); });
  }, [port?.photoPath, moTa]);

  const huyTim = React.useCallback(() => {
    void cancelGround().catch(() => undefined);
  }, []);

  /* ── BẤM MỘT DÒNG = CHỌN / BỎ CHỌN một vật thể (05/09, §1.4) ─────────────────────────────
     Trước 05/09 mỗi cú bấm ĐỔ THÊM nét vào sổ và không có trạng thái «đang chọn» — bấm «person»
     rồi «cell phone» là mặt nạ hợp của cả hai mà màn hình không nói, và đó là một nửa của ca
     «chọn điện thoại, xoá cả người». Nay một dòng là một công tắc: chọn thì nét vào sổ dưới tên
     vật ấy, bỏ chọn thì rút ĐÚNG những nét ấy ra (`boVatThe`), nét tay và vật khác để nguyên.

     MẶT NẠ: có bộ chọn vùng thì gửi HỘP cho SAM để lấy mặt nạ ÔM SÁT vật — gửi hộp chứ KHÔNG
     gửi tâm hộp làm chấm, vì đó là nửa còn lại của ca ấy: chấm giữa điện thoại trên tay người,
     SAM trả ba phương án lồng nhau và luật «to nhất» chọn cả người (đo 05/09: 52,4 % khung, iou
     0,047; với hộp: 1,5 % khung, iou 0,964). Không có bộ chọn (hoặc nó lỗi) thì lùi về lấp
     cả hộp — vẫn đúng vật, chỉ thừa một vành nền quanh nó, và nhãn dưới danh sách nói vậy. */
  const bamVatThe = React.useCallback((b: HopDo) => {
    if (!kho || !port?.photoPath) return;
    const id = idVatThe(b);
    if (vatThe.some((v) => v.id === id)) { boVatThe(id); return; }
    const anh = port.photoPath;
    const khoAnh: KhoKhung = kho;
    const lapHop = (): void => {
      chonVatThe({ id, hop: b, net: netTuHop(b.hopTyLe, khoAnh), nguon: 'hop' });
    };
    if (coChon !== true) { lapHop(); return; }
    setDangChonVat(id);
    void segmentAt(anh, [], { hop: [...b.hopTyLe] as [number, number, number, number] })
      .then((r) => {
        if (anhHienTai.current !== anh) return;
        const net = netTuDai(r.dai, r.cao, khoAnh);
        if (net.length === 0) { lapHop(); return; }
        chonVatThe({ id, hop: b, net, nguon: 'sam' });
      })
      .catch((e: unknown) => {
        if (anhHienTai.current !== anh) return;
        const ma = (e as { status?: number })?.status;
        // 409 = «chưa có trọng số»: khoá cửa SAM cho cả phiên, và vật này lấp hộp — không để
        // một cú bấm chết câm.
        if (ma === 409) { setCoChon(false); setThieuSam(true); }
        else setLoiDo(typeof e === 'string' ? e : (e as Error)?.message ?? String(e));
        lapHop();
      })
      .finally(() => { setDangChonVat((c) => (c === id ? null : c)); });
  }, [kho, port?.photoPath, vatThe, coChon]);

  /* ── CHỈ ĐỂ CHỌN ────────────────────────────────────────────────────────────────────────
     CÂY CỌ LÀ MẶT BẤM, và đó là một quyết định chứ không phải một chỗ tiết kiệm: khung xem
     ảnh đã có đúng một mặt bấm ghi được toạ độ chuẩn hoá 0..1 — cái cọ. Dựng một lớp bắt
     chuột thứ hai chỉ để nhận «một cái chấm» là dựng lại toàn bộ phép đổi toạ độ ↔ zoom ↔
     xoay ↔ lật mà `MaskOverlay` đã trả giá một lần, và là hai lớp phải giữ khớp mãi mãi.

     Nên quy ước là thứ Đại ca vốn đã biết: **chấm cọ = «cái này», chấm bằng cọ TÔ BỚT =
     «không phải cái này»**. Nét chỉ là ngón tay chỉ, không phải mặt nạ — `datLapSam` xoá
     chúng đi và thay bằng mặt nạ SAM trả về, vì để lại một chấm cọ trong mặt nạ là vá thừa
     đúng chỗ vừa chỉ.

     Không nút Huỷ ở đây, và lần này là một lựa chọn có số: cú bấm ĐẦU trên một ảnh ~0,7 giây
     (encoder), những cú sau ~15 ms vì nhúng đã nằm trong bộ nhớ đệm của engine. Nuôi một nút
     Huỷ cho 0,7 giây là nuôi một nút gần như không ai bấm kịp — và `/segment` của engine cũng
     không có cửa huỷ (quyết định 2 của `_segment_post`); việc dài thật là `/ground`, có huỷ. */
  const chiDeChon = React.useCallback((pa?: number) => {
    if (!port?.photoPath || !kho) return;
    const cham = hutCham(docNet());
    if (cham.length === 0) {
      setLoiChon(null);
      return;
    }
    const diem: SegmentPoint[] = cham.map((c) => [c.x, c.y, c.duong ? 1 : 0]);
    setDangChon(true);
    setLoiChon(null);
    void segmentAt(port.photoPath, diem, pa === undefined ? {} : { phuongAn: pa })
      .then((r) => {
        setKetChon(r);
        datLapSam(netTuDai(r.dai, r.cao, kho));
      })
      .catch((e: unknown) => {
        const ma = (e as { status?: number })?.status;
        // 409 = «chưa có trọng số» — trạng thái đổi được ngay trong phiên (Đại ca vừa xoá model
        // trong Config Hub), nên cập nhật luôn cửa thứ hai thay vì để nút sáng mà bấm là đỏ.
        if (ma === 409) { setCoChon(false); setThieuSam(true); setLoiChon(null); }
        else setLoiChon(typeof e === 'string' ? e : (e as Error)?.message ?? String(e));
      })
      .finally(() => { setDangChon(false); });
  }, [port?.photoPath, kho]);

  /* «Rộng hơn» / «Hẹp hơn» — một cú bấm cho BA câu trả lời lồng nhau (cả người · cái đầu · cái
     mặt), và engine chọn cái RỘNG NHẤT vì sai về phía rộng thì cọ tô bớt chữa được. Hai nút này
     đi giữa ba câu ấy, KHÔNG chạy lại encoder (15 ms).

     Sắp theo DIỆN TÍCH đo được, không theo chỉ số 0/1/2: thứ tự kênh của đồ thị là chuyện của
     bản xuất ONNX, còn «cái nào to hơn» là một câu trả lời được bằng phép so. */
  const doiPhuongAn = React.useCallback((buoc: 1 | -1) => {
    if (!ketChon) return;
    const xep = [...ketChon.phuongAn].sort((a, b) => a.dienTich - b.dienTich);
    const i = xep.findIndex((o) => o.i === ketChon.chon);
    const ke = xep[i + buoc];
    if (ke) chiDeChon(ke.i);
  }, [ketChon, chiDeChon]);

  const rongHonDuoc = ketChon !== null
    && ketChon.phuongAn.some((o) => o.dienTich > (ketChon.phuongAn[ketChon.chon]?.dienTich ?? 0));
  const hepHonDuoc = ketChon !== null
    && ketChon.phuongAn.some((o) => o.dienTich < (ketChon.phuongAn[ketChon.chon]?.dienTich ?? 0));

  const xongChon = React.useCallback(() => {
    xongPhienSam();
    setKetChon(null);
    setLoiChon(null);
  }, []);

  const giu = React.useCallback(() => {
    void giuKetQua(cuaGhiThat).then((duong) => {
      if (duong) port?.onKept(duong);
    });
  }, [port]);

  /* «Bỏ» XOÁ BẢN TẠM THẬT — luật V4 của `check:ai:vedia`. */
  const bo = React.useCallback(() => {
    void boKetQua(cuaGhiThat);
  }, []);

  const phaChu = st.pha === 'dungmask' ? t('Building the mask…')
    : st.pha === 'dangve' ? t('Inpainting… a wide area takes a while')
      : st.pha === 'hacanh' ? t('Writing the temp file…') : null;

  if (!port?.photoPath) {
    return <p className="text-caption text-ink-mute">{t('Open a photo first.')}</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      {/* ── CỌ ─────────────────────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant={port.holding ? 'primary' : 'secondary'}
          icon={<Paintbrush />}
          onClick={() => port.onHold(!port.holding)}
        >
          {port.holding ? t('Drop Brush') : t('Take Brush')}
        </Button>
        <span className="text-caption tabular-nums text-ink-mute">
          {t('{n} strokes', { n: net.length })}
        </span>
        <span className="flex-1" />
        <Button size="sm" variant="ghost" disabled={net.length === 0} onClick={xoaNet}>
          {t('Clear Strokes')}
        </Button>
      </div>

      {/* ── DÒ VẬT THỂ — điền sẵn mặt nạ. Đứng NGAY DƯỚI hàng cọ vì nó là cách thứ hai để làm
          đúng việc của hàng ấy, không phải một tính năng riêng: bấm một hộp là mặt nạ có sẵn,
          rồi vẫn cầm cọ tô thêm/tô bớt như thường. Chỉ mọc khi đủ CẢ HAI cửa (cờ engine + trọng
          số có thật) — luật «không nút giả». */}
      {coDo === true || coMoTa === true ? (
        <div className="flex flex-col gap-2">
          {coDo === true ? (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={<ScanSearch />}
                disabled={dangDo || dangChayLuot}
                onClick={doVatThe}
              >
                {dangDo ? t('Scanning…') : t('Find Objects')}
              </Button>
              {hop !== null ? (
                <span className="text-caption tabular-nums text-ink-mute">
                  {(() => {
                    // Đếm RIÊNG hộp 80 lớp — hộp theo mô tả có dòng đếm của chính nó ở dưới.
                    const n = hop.filter((b) => b.moTa === undefined).length;
                    return n === 0 ? t('Nothing found') : t('{n} found', { n });
                  })()}
                </span>
              ) : null}
            </div>
          ) : null}

          {/* ── TÌM THEO MÔ TẢ (05/09) — ô chữ + nút, cùng hàng với «Dò vật thể» vì là cùng một
              việc với lưới rộng hơn: 80 lớp không có «cái kính». Enter = Tìm. Tiến trình vẽ theo
              thời gian engine dự báo (một lượt ORT không báo giữa chừng), Huỷ cắt thật. Gợi ý gõ
              gì nằm ở placeholder + tooltip, không phải một đoạn văn thường trực (`check:chu`). */}
          {coMoTa === true ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <Input
                  id={idMoTa}
                  size="sm"
                  value={moTa}
                  placeholder={t('e.g. glasses, microphone, hand')}
                  title={t('Type what to find, in English — kính, micro, tay are translated for you. Separate several with commas.')}
                  aria-label={t('Find what?')}
                  disabled={dangTim || dangChayLuot}
                  onChange={(e) => setMoTa(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !dangTim) { e.preventDefault(); timTheoMoTa(); } }}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<TextSearch />}
                  disabled={dangTim || dangChayLuot || moTa.trim().length === 0}
                  onClick={timTheoMoTa}
                >
                  {dangTim ? t('Finding…') : t('Find')}
                </Button>
                {dangTim ? (
                  <Button size="sm" variant="ghost" onClick={huyTim}>{t('Cancel')}</Button>
                ) : null}
              </div>
              {dangTim ? (
                <ProgressBar
                  size="sm"
                  value={tienDoTim}
                  aria-label={t('Finding “{q}”… about {s}s', { q: moTa.trim(), s: (duBaoTong / 1000).toFixed(0) })}
                />
              ) : null}
              {!dangTim && ketTim !== null ? (
                <p className="text-caption tabular-nums text-ink-mute">
                  {ketTim.n === 0
                    ? t('Nothing found for “{q}” — try another word.', { q: ketTim.q })
                    : t('{n} found for “{q}”', { n: ketTim.n, q: ketTim.q })}
                </p>
              ) : null}
              {loiTim !== null ? <p className="text-caption text-danger-ink">{loiTim}</p> : null}
            </div>
          ) : null}

          {/* DANH SÁCH ĐỌC ĐƯỢC (05/09, §1.4 — thay cho dãy nút ghost «kiểu tab»): mỗi dòng một
              `ListRow` — ô ảnh cắt đúng hộp · tên (VI) · độ tin cậy + phần khung · dấu tích khi
              đang chọn. Sắp theo diện tích giảm dần (engine sắp, app không sắp lại): thứ choán
              khung là thứ mắt thấy trước. `role="option"` + `aria-selected` để trạng thái chọn
              không chỉ là màu. Rê chuột/tab tới dòng ⇒ canvas vẽ hộp nét đứt của đúng vật ấy. */}
          {hop !== null && hop.length > 0 ? (
            <ul className="flex flex-col gap-1" role="listbox" aria-multiselectable="true" aria-label={t('Detected objects')}>
              {hop.map((b) => {
                const id = idVatThe(b);
                const chon = vatThe.find((v) => v.id === id) ?? null;
                const dang = dangChonVat === id;
                const ten = pickEngineText(lang, b.lopVi, b.lop);
                return (
                  <li key={id} role="presentation">
                    <button
                      type="button"
                      role="option"
                      aria-selected={chon !== null}
                      aria-busy={dang || undefined}
                      className="block w-full text-left disabled:opacity-60"
                      disabled={!kho || dangChayLuot || dang}
                      onClick={() => bamVatThe(b)}
                      onMouseEnter={() => datHoverVatThe(id)}
                      onMouseLeave={() => datHoverVatThe(null)}
                      onFocus={() => datHoverVatThe(id)}
                      onBlur={() => datHoverVatThe(null)}
                    >
                      <ListRow
                        interactive
                        selected={chon !== null}
                        icon={<OAnhVat hop={b.hopTyLe} kho={kho} thumbUrl={port.thumbUrl} />}
                        title={ten}
                        subtitle={(
                          <span className="tabular-nums">
                            {t('{p}% confidence · {a}% of frame', {
                              p: Math.round(b.diem * 100),
                              a: b.dienTich < 0.01 ? '<1' : Math.round(b.dienTich * 100),
                            })}
                            {b.moTa !== undefined ? ` · ${t('by description')}` : ''}
                            {chon?.nguon === 'hop' ? ` · ${t('whole box')}` : ''}
                          </span>
                        )}
                        trailing={dang
                          ? <Loader2 className="size-4 animate-spin text-ink-mute" />
                          : chon !== null ? <Check className="size-4 text-brand" /> : null}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {hop !== null && hop.length > 0 ? (
            <p className="text-caption text-ink-mute">
              {coChon === true
                ? t('Tap a row to select it — its mask shows on the canvas. Tap again to deselect; trim with the brush before erasing.')
                : t('Tap a row to select it — the whole box shows on the canvas. Tap again to deselect; trim with the brush before erasing.')}
            </p>
          ) : null}
          {loiDo !== null ? <p className="text-caption text-danger-ink">{loiDo}</p> : null}
        </div>
      ) : null}

      {/* ── CHỈ ĐỂ CHỌN — mặt nạ ÔM SÁT vật, đứng ngay dưới «Dò vật thể» vì nó là bước kế của
          đúng hàng ấy: hộp chữ nhật gọt xuống thành hình của chính cái vật. Cùng luật «không
          nút giả»: chỉ mọc khi đủ CẢ HAI cửa (cờ `segment` của engine + bốn file trọng số). */}
      {coChon === true ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<MousePointerClick />}
              /* Sáng khi có chấm TAY mới (kể cả chấm âm) hoặc còn cụm chấm đã chỉ — nét của vật
                 thể đang chọn KHÔNG tính: chúng là mặt nạ, không phải ngón tay chỉ (05/09). */
              disabled={dangChon || dangChayLuot || !kho
                || (demNetTay(net, true) === 0 && docChamSam().length === 0)}
              onClick={() => chiDeChon()}
            >
              {dangChon ? t('Selecting…') : t('Point to Select')}
            </Button>
            {ketChon !== null ? (
              <span className="text-caption tabular-nums text-ink-mute">
                {t('{p}% of frame', { p: Math.round(ketChon.dienTich * 100) })}
              </span>
            ) : null}
          </div>

          {/* Hai nút này đi giữa BA câu trả lời lồng nhau của cùng một cú chỉ, không chạy lại
              encoder — 15 ms một lần đổi ý. Nút tắt khi đã ở đầu hoặc cuối dải. */}
          {ketChon !== null ? (
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="ghost"
                disabled={!rongHonDuoc || dangChon || dangChayLuot}
                onClick={() => doiPhuongAn(1)}
              >
                {t('Wider')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!hepHonDuoc || dangChon || dangChayLuot}
                onClick={() => doiPhuongAn(-1)}
              >
                {t('Tighter')}
              </Button>
              <span className="flex-1" />
              <Button size="sm" variant="ghost" onClick={xongChon}>{t('Done Picking')}</Button>
            </div>
          ) : null}

          <p className="text-caption text-ink-mute">
            {ketChon === null
              ? t('Dab the brush on what should go, then press. The eraser brush dabs mean “not this”.')
              : t('Dab again to refine, or trim with the brush before erasing.')}
          </p>
          {loiChon !== null ? <p className="text-caption text-danger-ink">{loiChon}</p> : null}
        </div>
      ) : null}

      {thieuSam ? (
        <p className="text-caption text-ink-mute">
          <span title={t('Point-to-select needs a 149 MB model — download it in Config Hub › Retouch. Until then, use the box list or the brush.')}>
            {t('Needs the picker model — get it in Config Hub.')}
          </span>
        </p>
      ) : null}

      {/* Thiếu trọng số thì nói LÝ DO và chỉ đường — không để một nút mờ câm, cũng không giấu
          hẳn tính năng rồi để Đại ca không bao giờ biết là có. */}
      {thieuTrongSo ? (
        <p className="text-caption text-ink-mute">
          <span title={t('Object finding needs a 36 MB model — download it in Config Hub › Retouch. Until then, brush by hand.')}>
            {t('Needs the finder model — get it in Config Hub.')}
          </span>
        </p>
      ) : null}
      {thieuGdino ? (
        <p className="text-caption text-ink-mute">
          <span title={t('Finding by description needs a 719 MB model — download it in Config Hub › Retouch. Until then, use the object list or the brush.')}>
            {t('Needs the description model — get it in Config Hub.')}
          </span>
        </p>
      ) : null}

      {/* ── CỠ CỌ, NHÌN THẤY ĐƯỢC — đọc/ghi ĐÚNG `useToolStore.maskRadius` mà phím `[` `]` đang
          đổi (qua `port.radius`). Đơn vị: phần trăm cạnh dài — cùng đơn vị và cùng cách hiện với
          thanh cỡ cọ của `Group.BrushBar`, để hai cây cọ của app đọc như một. */}
      <Slider
        label={t('Brush size')}
        value={Math.round(port.radius * 1000) / 10}
        min={port.radiusMin * 100}
        max={port.radiusMax * 100}
        step={0.1}
        onChange={(v) => port.onRadius(v / 100)}
        format={(v: number) => `${v.toFixed(1)}%`}
      />

      {/* ── NGƯỠNG, NÓI TRƯỚC CÚ BẤM — «~N ô» là số lượt LaMa engine thật sự phải chạy nối nhau:
          hộp bao mặt nạ ở PIXEL THẬT chia cho ô lõi 512 px, đúng cách engine xếp ô. */}
      {coNet ? (
        <p className="text-caption text-ink-mute">
          {seXoa !== null ? <span className="text-ink-soft">{t('Will erase: {what}', { what: seXoa })}</span> : null}
          {seXoa !== null ? ' · ' : ''}
          {t('~{o} tiles · {mp} MP masked', { o: uoc.o, mp: uoc.mp.toFixed(1) })}
          {uoc.ms !== null ? ` · ${t('~{s}s', { s: (uoc.ms / 1000).toFixed(0) })}` : ''}
        </p>
      ) : (
        <p className="text-caption text-ink-mute">
          {t('Nothing brushed yet — take the brush and paint over what should go.')}
        </p>
      )}
      {coNet && uoc.lau ? (
        <p className="text-caption text-warn-ink">
          {t('Wide selection: the engine runs {o} patches back to back (512 px per tile). A tighter brush is much faster.', { o: uoc.o })}
        </p>
      ) : null}

      {/* ── CỜ NĂNG LỰC: nói LÝ DO khoá, không để một cái nút mờ câm ───────────────────── */}
      {coNen === false ? (
        <Callout tone="warn" size="sm" icon={<AlertTriangle />}>
          {t('The running engine is older than the app and has no large-area inpainting, so this button is locked. Restart the engine in Config Hub.')}
        </Callout>
      ) : null}

      {/* ── CHẠY · HUỶ ────────────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2">
        <Button size="sm" variant="primary" className="flex-1" icon={<Eraser />} disabled={!chayDuoc} onClick={chay}>
          {t('Erase Object')}
        </Button>
        {/* Nút Huỷ sống suốt từ khoảnh [A] (dựng mặt nạ), KHÔNG chỉ từ lúc engine trả lời. */}
        {dangChayLuot ? (
          <Button size="sm" variant="secondary" onClick={huyXoa}>{t('Cancel')}</Button>
        ) : null}
      </div>

      {phaChu ? <p className="text-caption text-ink-soft">{phaChu}</p> : null}
      {st.pha === 'huy' ? (
        <p className="text-caption text-ink-mute">
          {t('Stopped waiting. The patch already in flight finishes on the engine side and then stops.')}
        </p>
      ) : null}
      {st.pha === 'loi' ? (
        <p className="text-caption text-danger-ink">
          {st.loi === 'chua-quet' ? t('Nothing brushed yet.') : st.loi}
        </p>
      ) : null}

      {/* ── GIỮ · BỎ. «Giữ» là lệnh DUY NHẤT ghi file kết quả ra đĩa ────────────────────── */}
      {st.ketQua ? (
        <div className="flex flex-col gap-2 rounded-control bg-sunken p-2">
          <p className="text-caption text-ink-mute">
            {t('Done in {s}s', { s: (st.ketQua.msChay / 1000).toFixed(1) })}
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" className="flex-1" icon={<Check />} onClick={giu}>
              {t('Keep This One')}
            </Button>
            <Button size="sm" variant="ghost" onClick={bo}>{t('Discard')}</Button>
          </div>
        </div>
      ) : null}

      {st.daGiu ? (
        <p className="text-caption text-ok-ink">
          {t('Saved: {name}', { name: st.daGiu.split('/').pop() ?? st.daGiu })}
        </p>
      ) : null}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐƯỜNG «SINH ẢNH» (mũi A5 31/08, nối tiếp A6) — nhóm đầu của tab
   ══════════════════════════════════════════════════════════════════════════════════════════
   Panel chỉ VẼ và BẤM. Nó không spawn gì, không phân tích tiến độ: khối byte thô của `sd-cli`
   do Rust chở về, `BoDocTienDo` bên `lib/sdcpp/tiendo.ts` đọc, và ở đây chỉ nhận trạng thái
   đã chín.

   ⛔ BỐN THỨ Ở ĐÂY KHÔNG PHẢI TRANG TRÍ:

   (1) `kho === null` (chưa hỏi xong) thì nút KHOÁ. Mời bấm một nút mà ta chưa biết máy có đủ
       trọng số không là mời Đại ca chờ 30 giây để nhận một câu lỗi.
   (2) Nút Huỷ hiện từ khoảnh BẤM, không phải từ lúc engine trả lời. Quãng engine nạp 7 GB là
       quãng màn hình câm nhất và cũng là quãng hay bị bấm Huỷ nhất.
   (3) Thanh tiến độ có HAI hình dạng, vì `TrangThaiTienDo` có hai pha khác hẳn nhau. Pha
       «đang nạp» vẽ sọc BẤT ĐỊNH; chỉ pha «đang chạy» mới vẽ phần trăm. Vẽ 0 % suốt lúc nạp
       là màn hình nói dối.
   (4) Ảnh phải HIỆN RA — và hiện Ở CANVAS, không phải trong ngăn bên phải (lệnh Đại ca 31/08).
       Tấm ảnh đi đúng con đường mọi tấm ảnh khác của app đi — `store.addPhotos` + `selectPhoto`
       — nên nó có luôn zoom, so sánh, và cả bộ núm chỉnh màu. Panel giữ lại đúng một dòng
       biên nhận + nút Bỏ.

   (5) BỐN NÚM CHỈNH nối tới ĐÚNG cờ sd-cli đã có: `-W` `-H` `--steps` `--seed` `--cfg-scale`.
       Không núm nào bịa ra một cờ engine không hiểu, và trần 1024 + bội số 64 là CHỐT — Rust
       `kep_kho` kẹp lại lần nữa ở tầng cuối.
*/

/**
 * Bốn khổ an toàn. Mọi cạnh là bội số 64, đúng như sd-cli đòi.
 *
 * NHÃN LÀ TỈ LỆ, KHÔNG PHẢI CHỮ (lệnh Đại ca 04/09 sau bản 2.0: «chữ story bị out ra ngoài; chỉnh
 * lại thành mấy cỡ size như 1:1, 3:4…»). VÌ SAO chữ tràn: bốn chữ Square/Portrait/Landscape/Story ở
 * 13px cộng glyph cần ~65 px mỗi ô, mà cột panel co tới 280 px (`w-shell-panel-fluid`) — ô thứ
 * tư hết chỗ và chữ chui ra ngoài rãnh. Một tỉ lệ `9:16` ở `text-mono` là bốn ký tự, không cần
 * dịch, và nói đúng thứ người chọn khổ cần biết. Kích thước px nằm ở tooltip của ô.
 */
const KHO_PRESETS = [
  { key: 'square', ratio: '1:1', icon: <Square />, width: 1024, height: 1024 },
  { key: 'portrait', ratio: '3:4', icon: <RectangleVertical />, width: 768, height: 1024 },
  { key: 'landscape', ratio: '4:3', icon: <RectangleHorizontal />, width: 1024, height: 768 },
  { key: 'story', ratio: '9:16', icon: <Smartphone />, width: 576, height: 1024 },
] as const;
type KhoKey = (typeof KHO_PRESETS)[number]['key'] | 'custom';

const PATH_BUOC = 'sinh.buoc';
const PATH_CFG = 'sinh.cfg';

/* TAY-A24 (chốt 26/09) — ca XOÁ VẬT của «Thay vùng tô»: KHÔNG câu lệnh ngầm nào («plain background» hay gì
   khác). Ô trống thì nút Sinh khoá như mọi chế độ; preset này chỉ ĐIỀN một câu sửa được vào chính ô người dùng
   đang nhìn, và thứ xuống `sd-cli` là đúng chữ trong ô (gate `check:ai:goiy`). Câu tả thứ LẤP VÀO, không tả vật
   cần xoá (đo 24/09 `bench/do_ai_ghep.py`: nêu tóc/người ở gần ⇒ 4/10 ca vẽ thêm). Tiếng Anh ở mọi ngôn ngữ
   giao diện: nó là đầu vào của model, không phải chữ giao diện — dịch nó là đổi thứ model nhận. */
const GOI_Y_XOA_VAT = 'empty background that continues the surrounding area seamlessly';

export function SinhAnhGroup({ t, onRaAnh, onBoAnh, port }: {
  port?: AiErasePort;
  t: TFunction;
  /** Tấm ảnh vừa sinh → dải phim + canvas. `undefined` = vỏ app chưa nối. */
  onRaAnh?: (duong: string) => void;
  /** Bỏ tấm vừa sinh → rút khỏi dải phim TRƯỚC khi file bị xoá, không để lại ô ma. */
  onBoAnh?: (duong: string) => void;
}) {
  const [kho, setKho] = React.useState<KhoSanSang | null>(null);
  const [prompt, setPrompt] = React.useState('');
  const [mode, setMode] = React.useState<'text' | ImageInputMode>('text');
  const [inputEdge, setInputEdge] = React.useState<512 | 1024>(512);
  const [strength, setStrength] = React.useState<.25 | .5 | .75 | 1>(.75);
  const [expansion, setExpansion] = React.useState(.25);
  /* HM-AI-09 · khổ kết quả của «Thay vùng tô». Mặc định = đường cũ (khổ làm việc) — giữ làm A/B. */
  const [ketQua, setKetQua] = React.useState<'lam-viec' | 'goc'>('lam-viec');
  const sourceRef = React.useRef(port?.photoPath);
  React.useEffect(() => {
    if (sourceRef.current !== port?.photoPath) { sourceRef.current = port?.photoPath; setMode('text'); }
  }, [port?.photoPath]);
  React.useEffect(() => {
    port?.onImageFullFrame?.(mode === 'masked');
    if (mode === 'masked') port?.onHold(true);
    return () => { port?.onImageFullFrame?.(false); if (mode === 'masked') port?.onHold(false); };
    // Port methods are host callbacks; re-running on each parent render would toggle the frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, port?.photoPath]);
  const [chay, setChay] = React.useState<string | null>(null); // id lượt đang chạy
  const [tienDo, setTienDo] = React.useState<TrangThaiTienDo | null>(null);
  /* CHIP VIỆC NỀN (HM-AI-02): instance NÀY đã chạy một lượt thì chính nó đang in tiến độ/kết quả
     của lượt ấy — chip header là thừa, ẩn suốt đời instance. Instance mới (panel mở lại sau khi
     đổi tab) không biết lượt cũ, nên KHÔNG ẩn: lúc ấy chip là thứ duy nhất nói sd-cli còn chạy. */
  const [daChay, setDaChay] = React.useState(false);
  React.useEffect(() => {
    if (!daChay) return;
    datAn(true, 'sdcpp');
    return () => datAn(false, 'sdcpp');
  }, [daChay]);
  const [loi, setLoi] = React.useState<string | null>(null);
  const [raAnh, setRaAnh] = React.useState<string | null>(null);
  const [daLuu, setDaLuu] = React.useState<string | null>(null);
  /* Bốn núm. Mặc định = đúng mặc định cũ của `cuaSinhAnh.sinhAnh`, nên bản này KHÔNG đổi hành
     vi của một lượt bấm-liền: 1024², 4 bước, cfg 1, seed −1 (engine tự bốc). */
  const [macDinh, setMacDinh] = React.useState<SdcppDefaults>(() => docSdcppDefaults());
  const [rong, setRong] = React.useState(macDinh.rong);
  const [cao, setCao] = React.useState(macDinh.cao);
  const [buoc, setBuoc] = React.useState(macDinh.buoc);
  const [cfg, setCfg] = React.useState(macDinh.cfg);
  const [seed, setSeed] = React.useState(macDinh.seed);

  /* Trung tâm cấu hình — nơi DUY NHẤT tải model (§5.4). Trạng thái phiên, không phải tham số. */
  const moHub = useStore((x) => x.setControlCenterOpen);

  /* Config Hub và tab AI là hai cửa của CÙNG cài đặt. Hub đổi khi panel đang mở
     thì cập nhật ngay; không cần đóng/mở lại panel hay khởi động app. */
  React.useEffect(() => {
    const nghe = (event: Event) => {
      const next = (event as CustomEvent<SdcppDefaults>).detail ?? docSdcppDefaults();
      setMacDinh(next);
      setRong(next.rong); setCao(next.cao); setBuoc(next.buoc); setCfg(next.cfg); setSeed(next.seed);
    };
    window.addEventListener(SDCPP_SETTINGS_EVENT, nghe);
    return () => window.removeEventListener(SDCPP_SETTINGS_EVENT, nghe);
  }, []);

  React.useEffect(() => {
    const next = { rong, cao, buoc, cfg, seed };
    setMacDinh(next);
    ghiSdcppDefaults(next);
  }, [rong, cao, buoc, cfg, seed]);

  React.useEffect(() => {
    let song = true;
    void khoSanSang().then((k) => { if (song) setKho(k); }).catch(() => { if (song) setKho(null); });
    return () => { song = false; };
  }, []);

  const bam = React.useCallback(() => {
    if (!prompt.trim()) { setLoi(t('Type a description first.')); return; }
    let imageInput;
    try {
      if (mode !== 'text') {
        if (!port?.photoPath || !port.captureImageInput) throw new Error(t('Open a photo first.'));
        imageInput = { mode, edge: inputEdge, strength, expansion,
          strokes: structuredClone(docNet()), snapshot: port.captureImageInput(mode === 'masked', inputEdge),
          khoGoc: mode === 'masked' && ketQua === 'goc' ? port.captureKhoGoc?.() : undefined };
      }
    } catch (e) { setLoi(String(e)); return; }
    const id = `sinh-${Date.now()}`;
    setChay(id); setDaChay(true); setLoi(null); setRaAnh(null); setDaLuu(null); setTienDo(null);
    void sinhAnh(id, { prompt, rong, cao, buoc, seed, cfg, imageInput }, setTienDo)
      .then((duong) => {
        setRaAnh(duong);
        /* LÊN CANVAS, không lên panel — xem luật (4). Một sợi dây, đi một chiều. */
        onRaAnh?.(duong);
      })
      .catch((e) => {
        const m = maLoi(e);
        setLoi(
          m === 'da-huy' ? t('Cancelled.')
            : m === 'prompt-trong' ? t('Type a description first.')
            : m === 'thieu-engine' ? t('This build has no image engine (sd-cli).')
            : m === 'thieu-model' ? t('FLUX.2-klein-4B is not installed — {n} file(s) missing, 6.97 GB one-time download.', { n: kho?.thieu.length ?? 3 })
            : t('The engine stopped: {m}', { m: t(e instanceof Error ? e.message : String(e)) }),
        );
      })
      // MỌI đường thoát đều phải nhả cờ chạy — thiếu một đường là một «busy ma» khoá cả thẻ.
      .finally(() => { setChay(null); });
  }, [prompt, rong, cao, buoc, seed, cfg, t, kho, onRaAnh, mode, port, inputEdge, strength, expansion, ketQua]);

  const huy = React.useCallback(() => { if (chay) void huySinhAnh(chay); }, [chay]);

  /* «Bỏ» phải XOÁ FILE THẬT trên đĩa, không chỉ ẩn khung ảnh đi (luật V4 của `check:ai:vedia`:
     một nút Bỏ không xoá gì là một kho rác vô hình). Màn hình dọn NGAY rồi mới gửi lệnh. */
  const bo = React.useCallback(() => {
    const duong = raAnh;
    if (!duong) return;
    setRaAnh(null); setTienDo(null);
    /* RÚT KHỎI DẢI PHIM TRƯỚC, xoá file sau. Ngược thứ tự là dải phim còn một ô trỏ vào một
       file đã biến mất — và cú `selectPhoto` kế tiếp sẽ đâm vào nó. */
    onBoAnh?.(duong);
    void boAnhSinh(duong);
  }, [raAnh, onBoAnh]);

  const giu = React.useCallback(() => {
    const tam = raAnh;
    if (!tam) return;
    setLoi(null);
    void luuAnhSinh(tam)
      .then((dich) => {
        if (!dich) return; // Đóng hộp thoại: tấm tạm vẫn còn để chọn lại hoặc Bỏ.
        onBoAnh?.(tam);
        onRaAnh?.(dich);
        setRaAnh(null);
        setTienDo(null);
        setDaLuu(dich);
      })
      .catch((e) => setLoi(t('The engine stopped: {m}', { m: String(e) })));
  }, [raAnh, onBoAnh, onRaAnh, t]);

  const thieu = kho && !kho.san_sang;
  const dangChay = chay !== null;
  const chayDuoc = !!kho?.san_sang && !dangChay && !raAnh && prompt.trim().length > 0 && (mode === 'text' || !!port?.photoPath);

  const phaChu = !tienDo ? null
    : tienDo.pha === 'nap-model' ? t('Loading engine… the first run can take a while')
    : tienDo.pha === 'dang-chay'
      ? t('Drawing… step {b}/{t}', { b: tienDo.buoc, t: tienDo.tong })
      : t('Done');
  /* `null` ⇒ sọc bất định. Xem luật (3) ở khối trên: KHÔNG quy pha «đang nạp» về 0 %. */
  const phanTram = !tienDo ? null
    : tienDo.pha === 'dang-chay' ? tienDo.phanTram
    : tienDo.pha === 'xong' ? 100
    : null;

  const khoKey: KhoKey =
    KHO_PRESETS.find((p) => p.width === rong && p.height === cao)?.key ?? 'custom';

  /* Hai núm số là HÀNG CỦA BẢNG, nên chúng nhận chấm «?» và nút Đặt lại của nhóm như mọi slider
     khác của app. `ctx` là một bộ chuyển: bảng ghi vào state React của chính component này. */
  const ctx = React.useMemo<PanelContext>(() => ({
    get: (path) => (path === PATH_BUOC ? (mode === 'text' ? buoc : 4) : path === PATH_CFG ? cfg : undefined),
    set: (path, value) => {
      if (typeof value !== 'number') return;
      if (path === PATH_BUOC) setBuoc(Math.round(value));
      if (path === PATH_CFG) setCfg(value);
    },
  }), [buoc, cfg, mode]);

  const rows: RowDef[] = [
    { kind: 'custom', id: 'input-mode', render: () => (
      <div className="flex flex-col gap-2">
        <Field label={t('Image generation mode')}>
          <select className={cn(INPUT_KHUNG, 'w-full px-2 text-body')} value={mode} disabled={dangChay} onChange={e => setMode(e.target.value as typeof mode)}>
            <option value="text">{t('Text to image')}</option><option value="restyle" disabled={!port?.photoPath}>{t('Restyle this photo')}</option>
            <option value="masked" disabled={!port?.photoPath}>{t('Replace painted area')}</option><option value="expand" disabled={!port?.photoPath}>{t('Expand canvas')}</option>
          </select>
        </Field>
        {mode !== 'text' && <>
          <p className="text-caption text-ink-soft">{mode === 'masked' && ketQua === 'goc'
            ? t('Uses current Retouch adjustments, without design overlays. Creates a new image at the original size.')
            : t('Uses current Retouch adjustments, without design overlays. Creates a new image at the selected working size.')}</p>
          <SegmentedControl size="sm" value={String(inputEdge)} onChange={v => setInputEdge(Number(v) as 512 | 1024)} options={[{ value: '512', label: '512 px', disabled: dangChay }, { value: '1024', label: '1024 px', disabled: dangChay }]} />
          <p className="text-caption text-ink-soft">{t('Aspect ratio is preserved; mirrored padding aligns the canvas to 64 pixels.')}</p>
          <Field label={t('Amount of change')}><SegmentedControl size="sm" fullWidth value={String(strength)} onChange={v => setStrength(Number(v) as .25 | .5 | .75 | 1)}
            options={[.25, .5, .75, 1].map(v => ({ value: String(v), label: `${Math.round(v * 100)}%`, disabled: dangChay }))} /></Field>
          <p className="text-caption text-ink-soft">{t('Four actual levels at four steps. Higher values change more of the source.')}</p>
          {(mode === 'masked' || mode === 'expand') && <p className="text-caption text-ink-soft">{t('Experimental: generated edges may be visible or differ in colour. Review the separate result before saving; the source stays unchanged.')}</p>}
          {mode === 'masked' && <>
            <Field label={t('Result size')}
              info={t('Full resolution generates on a crop around the painted area, then blends it back into the original-size photo; outside the painted area stays pixel-identical. Working size is the previous behaviour, kept for comparison.')}>
              <SegmentedControl size="sm" fullWidth value={ketQua} onChange={v => setKetQua(v as 'lam-viec' | 'goc')}
                options={[{ value: 'lam-viec', label: t('Working size'), disabled: dangChay },
                  { value: 'goc', label: t('Full resolution'), disabled: dangChay || !port?.captureKhoGoc }]} />
            </Field>
            {/* Đo 24/09 (`bench/do_ai_ghep.py`, 10 ca 44,8 MP): ở khổ gốc model thấy vùng quanh chỗ tô RÕ, nên
                câu lệnh nêu tóc/người ở gần ⇒ 4/10 ca vẽ thêm một mớ tóc; tả thứ cần lấp ⇒ cả ba ca ấy sạch. */}
            {ketQua === 'goc' && <p className="text-caption text-ink-soft">{t('Describe what should fill the painted area (for example “plain studio backdrop”), not the object to remove. Naming nearby hair or people can make the model draw more of them.')}</p>}
            <p className="text-caption text-ink-soft">{t('Paint on the full image; crop and rotation are temporarily hidden. Outside the painted mask stays unchanged in the working image. Results depend on the subject.')}</p>
            <Button size="sm" variant="secondary" disabled={dangChay} onClick={() => port?.onHold(true)}>{t('Paint region')}</Button>
          </>}
          {mode === 'expand' && <Field label={t('Border on each side')}><SegmentedControl size="sm" value={String(expansion)} onChange={v => setExpansion(Number(v))}
            options={[.1, .25, .5].map(v => ({ value: String(v), label: `${Math.round(v * 100)}%`, disabled: dangChay }))} /></Field>}
        </>}
      </div>
    ) },
    {
      kind: 'custom',
      id: 'prompt',
      render: () => (
        <Field label={t('Prompt')} htmlFor="sky-sinh-prompt">
          <textarea
            id="sky-sinh-prompt"
            className={TEXTAREA}
            rows={3}
            value={prompt}
            disabled={dangChay}
            placeholder={t('e.g. a red apple on a white table')}
            onChange={(e) => setPrompt(e.currentTarget.value)}
          />
          {mode === 'masked' ? (
            <Button size="sm" variant="ghost" className="mt-2 self-start" disabled={dangChay}
              title={t('Writes an editable description of the background into the prompt — nothing is sent that is not in this box.')}
              onClick={() => setPrompt(GOI_Y_XOA_VAT)}>
              {t('Remove object: suggest a prompt')}
            </Button>
          ) : null}
        </Field>
      ),
    },
    {
      kind: 'custom',
      id: 'kho',
      render: () => mode !== 'text' ? null : (
        <Field
          label={t('Image Size')}
          actions={<span className="text-mono-sm text-ink-soft">{rong} × {cao}</span>}
        >
          {/* Khổ = glyph + TỈ LỆ mono trong một SegmentedControl `h-control-sm` — không ô tự vẽ.
              `@container` đo BỀ NGANG CỦA CHÍNH HÀNG NÀY, không phải cửa sổ (app phóng UI bằng
              CSS `zoom`, cùng lẽ với `DaiChiSo`/`NewDocumentDialog`): dưới 272 px glyph ẨN, chỉ
              còn tỉ lệ — bốn ô × (16 đệm + ~30 chữ mono) ≈ 190 px thì vừa mọi bề rộng panel;
              glyph 14 + khe 4 chỉ hiện khi rãnh đủ cho cả bốn (4 × 64 + 3 × 2 + 4 = 266). Chữ
              KHÔNG bao giờ bị cắt hay tràn — đó là điều Đại ca chụp được ở bản 2.0. */}
          <div className="@container w-full">
            <SegmentedControl<KhoKey>
              size="sm"
              fullWidth
              value={khoKey}
              aria-label={t('Image Size')}
              onChange={(k) => {
                const p = KHO_PRESETS.find((x) => x.key === k);
                if (p) { setRong(p.width); setCao(p.height); }
              }}
              options={KHO_PRESETS.map((p) => ({
                value: p.key,
                title: `${p.width} × ${p.height} px`,
                disabled: dangChay,
                label: (
                  <span className="inline-flex items-center gap-1 text-mono">
                    <span aria-hidden="true" className="hidden @min-[272px]:inline-flex [&>svg]:size-3.5 [&>svg]:shrink-0">
                      {p.icon}
                    </span>
                    {p.ratio}
                  </span>
                ),
              }))}
            />
          </div>
        </Field>
      ),
    },
    {
      kind: 'slider',
      label: 'Steps',
      path: PATH_BUOC,
      polarity: 'unipolar',
      default: SDCPP_DEFAULTS.buoc,
      min: 1,
      max: 50,
      step: 1,
      info: 'How many refinement passes. This model is distilled, so 4 steps already give an image; more steps cost almost linearly more time for very little gain.',
      disabledWhen: () => dangChay || mode !== 'text',
    },
    {
      kind: 'slider',
      label: 'Prompt Adherence',
      path: PATH_CFG,
      polarity: 'unipolar',
      default: SDCPP_DEFAULTS.cfg,
      min: 1,
      max: 20,
      step: 0.1,
      format: (v) => v.toFixed(1),
      info: 'How tightly the engine follows your description. Too high burns and stiffens the image; for a distilled model around 1 is the right place.',
      disabledWhen: () => dangChay,
    },
    {
      kind: 'custom',
      id: 'seed',
      /* SEED — ô nhập, không thanh trượt: khoảng của nó là cả dải 32 bit, và giá trị người ta
         cần gõ vào đây là một con số ĐÃ BIẾT (chép lại từ một lượt trước). Con xúc xắc bốc một
         seed cố định để tinh chỉnh câu tả quanh nó. */
      render: () => (
        <Field
          label={t('Seed')}
          htmlFor="sky-sinh-seed"
          info={t('Same prompt + same seed = the exact same image. Leave it at −1 for a different image every run. Press the dice to lock a seed and then tune the wording around it.')}
          actions={seed < 0 ? <span className="text-mono-sm text-ink-soft">{t('−1 · random')}</span> : undefined}
        >
          <div className="flex items-center gap-2">
            <Input
              id="sky-sinh-seed"
              size="sm"
              mono
              type="number"
              value={seed}
              min={-1}
              step={1}
              disabled={dangChay}
              /* Ô trống / chữ rác ⇒ về −1 chứ không về `NaN`: một `NaN` bay xuống Rust là một
                 `f32::clamp` panic hoặc một seed vô nghĩa, và cả hai đều khó đọc hơn «tự động». */
              onChange={(e) => {
                const n = Number.parseInt(e.currentTarget.value, 10);
                setSeed(Number.isFinite(n) ? n : -1);
              }}
            />
            <Button
              size="sm"
              variant="secondary"
              icon={<Dices />}
              disabled={dangChay}
              title={t('Roll a fixed seed, then tune the wording around it')}
              onClick={() => setSeed(Math.floor(Math.random() * 2_147_483_647))}
            >
              {t('Roll')}
            </Button>
          </div>
        </Field>
      ),
    },
    {
      kind: 'custom',
      id: 'hanh-dong',
      render: () => (
        <div className="flex flex-col gap-2">
          {/* KHÔNG NÚT GIẢ — thiếu gì nói thẳng thiếu cái ấy, và chỉ đường tới nơi tải: tải
              chỉ ở Trung tâm cấu hình (§5.4). Tách «thiếu model» khỏi «thiếu engine»: model thì
              Đại ca tải được, engine thì phải dựng lại bản cài. */}
          {thieu ? (
            <Callout tone="warn" size="sm">
              {kho.co_engine
                ? t('FLUX.2-klein-4B is not installed — {n} file(s) missing, 6.97 GB one-time download.', { n: kho.thieu.length })
                : t('This build has no image engine (sd-cli).')}
              {kho.co_engine ? (
                <div className="mt-2">
                  <Button size="sm" variant="secondary" onClick={() => moHub(true)}>
                    {t('Open Config Hub')}
                  </Button>
                </div>
              ) : null}
            </Callout>
          ) : null}

          <div className="flex items-center gap-2">
            {/* Khoá `Generate Image`, KHÔNG phải `Generate`: khoá ngắn ấy MiniMax dịch «Tạo video» trong
                mảnh shell, và mảnh shell spread SAU mảnh retouch nên nó thắng — đo được trong Chrome
                04/09: nút sinh ẢNH của tab AI ghi «Tạo video». Một khoá riêng thì không ai đè được. */}
            <Button size="sm" variant="primary" className="flex-1" disabled={!chayDuoc} icon={<ImageIcon />} onClick={bam}>
              {t('Generate Image')}
            </Button>
            {/* Sống từ khoảnh BẤM, không từ lúc engine trả lời — luật (2). */}
            {dangChay ? (
              <Button size="sm" variant="secondary" onClick={huy}>{t('Cancel')}</Button>
            ) : null}
          </div>

          {phaChu ? (
            <div className="flex flex-col gap-1">
              <span className="text-caption text-ink-soft">{phaChu}</span>
              <ProgressBar
                size="sm"
                value={phanTram ?? 0}
                indeterminate={phanTram === null}
                aria-label={phaChu}
              />
            </div>
          ) : null}
          {loi ? <p className="text-caption text-danger-ink">{loi}</p> : null}

          {/* BIÊN NHẬN — tấm ảnh đã lên CANVAS, không vẽ lại nó ở đây. Xem luật (4). */}
          {raAnh ? (
            /* Chữ một dòng, hai nút hàng dưới — cùng khuôn hộp kết quả của «Xoá vật thể». Bản cũ
               xếp chữ + hai nút trên MỘT hàng: ở panel 280–300 px hai nút ăn ~170 px, dòng biên
               nhận chỉ còn «Đã sinh: si…» (04/09). */
            <div className="flex flex-col gap-2 rounded-control bg-sunken p-2">
              <p className="min-w-0 truncate text-caption text-ok-ink" title={raAnh}>
                {t('Generated: {name} — now on the canvas', { name: raAnh.split('/').pop() ?? raAnh })}
              </p>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" className="flex-1" icon={<Save />} onClick={giu}>{t('Keep This One')}</Button>
                <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={bo}>{t('Discard')}</Button>
              </div>
            </div>
          ) : null}
          {daLuu ? (
            <p className="truncate text-caption text-ok-ink" title={daLuu}>
              {t('Saved: {name}', { name: daLuu.split('/').pop() ?? daLuu })}
            </p>
          ) : null}
        </div>
      ),
    },
  ];

  const def: GroupDef = {
    id: 'ai.sinh',
    title: 'Generate Image',
    defaultOpen: true,
    /* Chip xanh, KHÔNG phải chữ xám: đây là điều đầu tiên Đại ca cần đọc được khi mở tab với
       một thư mục ảnh cưới của khách trong tay. `uppercase` khai để Chip chọn token viết-hoa —
       chuỗi nguồn vẫn câu thường (§1). */
    badge: <Chip tone="green" size="micro" className="uppercase">{t('Runs on this Mac')}</Chip>,
    /* Câu này là LỜI HỨA VỀ QUYỀN RIÊNG TƯ, không phải một dòng quảng cáo: nó đúng vì cả hai
       đường còn lại đều chạy bằng engine đóng kèm. Ngày nào có một đường ra mạng, câu này phải
       đi trước. Gate `check:ai:noimay` canh đúng chuyện đó — ở đây lẫn ở bản VI trong mảnh. */
    info: 'Every path in this tab processes photos on this Mac. Your photos never leave this machine: no account, no API key, no credits. Only the one-time AI pack installation needs a network.',
    rows,
  };

  return <Group def={def} ctx={ctx} />;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   ĐƯỜNG THỨ BA · CLIP ĐỘNG (HM-AI-18) — ảnh đã chỉnh làm khung đầu F2V của MiniMax
   ══════════════════════════════════════════════════════════════════════════════════════════

   MỘT NÚT, KHÔNG SINH GÌ Ở ĐÂY: engine xuất ảnh đang mở về khổ F2V gần nhất (cắt bám mặt), MiniMax
   nhận làm khung đầu và app chuyển sang MiniMax — Boss tự gõ prompt, tự bấm Generate ở đó. Lời hứa
   «chạy tại máy» ở header nhóm đầu vẫn đúng: MiniMax H3 chạy bằng `h3-metal` trên máy này.
   Nút PHỤ (secondary): mỗi mặt màn một hành động chính, và hành động chính của tab là «Sinh ảnh». */

/** Mã lỗi của cầu → câu người đọc. `BUSY` là ca đã hứa trong đặc tả: đang sinh thì TỪ CHỐI. */
function chuLoiClip(t: TFunction, code: MaLoiMoTrongMiniMax): string {
  if (code === 'BUSY') return t('MiniMax is generating a video — wait for it to finish, then try again.');
  if (code === 'CHUA_NOI') return t('MiniMax is not available in this build.');
  return t('Could not export this photo as a start frame — try again.');
}

function ClipDongGroup({ t, port }: { t: TFunction; port?: AiErasePort }) {
  const [dang, setDang] = React.useState(false);
  const [loi, setLoi] = React.useState<{ chu: string; chiTiet?: string } | null>(null);
  const pushToast = useStore((x) => x.pushToast);
  const trongVo = isDesktop();
  const coAnh = !!port?.photoPath && !!port.captureKhungDauF2V;
  /* Ảnh đổi thì câu lỗi của ảnh trước không còn đúng. */
  React.useEffect(() => { setLoi(null); }, [port?.photoPath]);
  const lyDo = !trongVo
    ? t('MiniMax runs only in the desktop app.')
    : !coAnh ? t('Open a photo first.') : null;

  const bam = async () => {
    if (dang || lyDo !== null || !port?.captureKhungDauF2V) return;
    let cua: CuaXuatKhungDau;
    try {
      cua = port.captureKhungDauF2V();
    } catch {
      setLoi({ chu: t('Open a photo first.') });
      return;
    }
    setDang(true);
    setLoi(null);
    const kq = await moAnhTrongMiniMax(cua, () => useStore.getState().setWorkspace('minimax'));
    setDang(false);
    if (kq.ok) {
      pushToast('ok', t('Opened in MiniMax as the F2V start frame — {aspect} · {w}×{h}. Write a prompt, then press Generate.', {
        aspect: kq.kho.tiLe, w: kq.kho.width, h: kq.kho.height,
      }));
      return;
    }
    setLoi({ chu: chuLoiClip(t, kq.code), chiTiet: kq.chiTiet });
  };

  const rows: RowDef[] = [{
    kind: 'custom',
    id: 'clip',
    render: () => (
      <div className="flex flex-col gap-2">
        <p className="text-caption text-ink-soft">
          {t('Nearest MiniMax size, cropped around the faces. The video file carries an AI label in its metadata.')}
        </p>
        <Button
          size="sm"
          variant="secondary"
          disabled={dang || lyDo !== null}
          title={lyDo ?? undefined}
          icon={dang ? <Loader2 className="animate-spin" /> : <Clapperboard />}
          onClick={() => { void bam(); }}
        >
          {dang ? t('Exporting the start frame…') : t('Open in MiniMax')}
        </Button>
        {/* Nút mờ LUÔN kèm lý do nhìn thấy được (KHÔNG NÚT GIẢ) — không chỉ trong tooltip. */}
        {lyDo !== null ? <p className="text-caption text-ink-soft">{lyDo}</p> : null}
        {loi ? <p className="text-caption text-danger-ink" title={loi.chiTiet}>{loi.chu}</p> : null}
      </div>
    ),
  }];

  const def: GroupDef = {
    id: 'ai.clip',
    title: 'Motion Clip',
    defaultOpen: false,
    info: 'Runs on this Mac: turns this edited photo into the start frame of a MiniMax F2V video. F2V stretches a start frame that does not match the video size, so the engine first exports the photo at the nearest MiniMax size (16:9 · 9:16 · 1:1 · 4:3 · 3:4), cropped around the faces, without design layers. You write the prompt and press Generate in MiniMax — nothing runs on its own. Every MiniMax video carries an AI label in its file metadata.',
    rows,
  };
  return <Group def={def} ctx={CTX_CAM} />;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PROPS
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export interface AiPanelProps extends PanelProps {
  /**
   * Hiện một bản AI lên khung xem chính, hoặc `null` để thôi.
   *
   * Panel KHÔNG tự chạm vào khung xem: ảnh trên khung xem là việc của vỏ app. Đây là đúng một
   * sợi dây, đi một chiều.
   */
  onAiPreview?: (url: string | null) => void;
  /**
   * ĐƯỜNG «XOÁ VẬT THỂ» (mũi A1, 31/08). Ảnh đang mở, cái cọ, và đường nạp file vừa ghi vào dải
   * phim đều do vỏ app bơm xuống. `undefined` = vỏ app chưa nối; nhóm vẫn vẽ nhưng nói «mở một
   * ảnh trước đã».
   */
  aiErase?: AiErasePort;
  /**
   * ĐƯỜNG «SINH ẢNH» → CANVAS (31/08). Tấm ảnh vừa sinh đi ra bằng một sợi dây một chiều: vỏ
   * app nhận đường đĩa rồi `addPhotos` + `selectPhoto`. `onBoAnhSinh` là vế ngược — rút ô khỏi
   * dải phim TRƯỚC khi file bị xoá.
   */
  onSinhAnh?: (duong: string) => void;
  onBoAnhSinh?: (duong: string) => void;
}

/* ══════════════════════════════════════════════════════════════════════════════════════════
   PANEL — hai nhóm, cùng khuôn `Group` với mọi tab khác
   ══════════════════════════════════════════════════════════════════════════════════════════ */

export function AiPanel({ onAiPreview, aiErase, onSinhAnh, onBoAnhSinh, className }: AiPanelProps) {
  const t = useT();

  /* MỖI ĐƯỜNG MỘT NHÓM. Nhóm đầu là «Sinh ảnh» vì nó là đường DUY NHẤT không đòi phải mở sẵn một
     tấm ảnh. Nhóm thứ ba «Clip động» (HM-AI-18) vào sau khi ĐÃ đọc lại lời hứa «chạy tại
     máy» ở header nhóm đầu: MiniMax H3 chạy bằng `h3-metal` trên máy này, không endpoint ngoài —
     câu hứa đổi «cả hai đường» thành «mọi đường», gate `check:ai:noimay` đếm đúng BA id `ai.*`
     (04/09: nhóm «Thư viện» đã gỡ hẳn theo lệnh Đại ca, gate canh cả chiều nó không quay lại). */
  const eraseDef: GroupDef = {
    id: 'ai.erase',
    title: 'Erase Object',
    defaultOpen: true,
    info: 'Runs on this Mac, nothing leaves it: the LaMa inpainter ships inside the app. Brush over the stranger or the object, then press Erase — the engine paints the hidden background back in. Hold Alt to un-paint, [ ] resizes the brush. The original is never overwritten: «Keep This One» writes a new file next to it, suffixed _AI_01.',
    rows: [{
      kind: 'custom',
      id: 'erase',
      render: () => <EraseBody t={t} port={aiErase ?? null} onAiPreview={onAiPreview} />,
    }],
  };

  return (
    <div className={cn('flex flex-col gap-4 pb-2', className)}>
      {/* Cùng nhịp với `GroupList` (nhóm · hairline · nhóm) — nhóm đầu là component có state
          nên không xếp chung một mảng def được. */}
      <SinhAnhGroup t={t} port={aiErase} onRaAnh={onSinhAnh} onBoAnh={onBoAnhSinh} />
      <Divider />
      <Group def={eraseDef} ctx={CTX_CAM} />
      <Divider />
      <ClipDongGroup t={t} port={aiErase} />
    </div>
  );
}
