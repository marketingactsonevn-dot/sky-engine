import { BangBienDoiClip } from './BangBienDoiClip';
/**
 * BẢNG THUỘC TÍNH CLIP — cột phải khi ngữ cảnh là `clip` (mũi FC-SIDEBAR, 29/08; chuẩn hoá 04/09).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * NÓ CHỈ CHỨA THỨ TIMELINE KHÔNG LÀM ĐƯỢC. ĐÓ LÀ CẢ LUẬT CỦA FILE NÀY.
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca: «tôi có thể trực tiếp chọn hay edit trên timeline được mà». Đúng — nên bảng này KHÔNG
 * dựng lại một danh sách clip, KHÔNG có nút chọn clip, KHÔNG có tay kéo trim. Chọn clip, kéo,
 * cắt, xoá: timeline. Còn lại là thứ timeline không có chỗ để hỏi: đổi tên · hai mốc nguồn đọc
 * được từng ký tự · giữ/bỏ · âm thanh (tắt tiếng, âm lượng, fade, khử ồn, tách) · màu · chống rung
 * · cảnh báo chạy quá đuôi nguồn.
 *
 * KHUÔN (sửa 05/09 theo lỗi 2.7): Card padding sm, tiêu đề = TÊN CLIP (danh
 * tính, BẤM ĐỂ SỬA tại chỗ), dòng phụ = MỘT dòng trạng thái mờ «#5 · sản phẩm · sẽ nén lại» (hệ
 * quả nói một lần ở header, không lặp dưới từng control), actions = chấm «?». Thân: dải chỉ số →
 * NĂM NHÓM. Không hairline nào trong thẻ.
 *
 * 05/09 — DANH TÍNH CLIP NÓI ĐÚNG MỘT LẦN (lỗi 2.7 của Đại ca: «chọn Clip 5 thì thấy nhiều nhãn
 * cùng nói đó là Clip 5»). Ảnh chụp đếm được BỐN: nhãn cột «Clip» · tiêu đề «Clip 05» · chip «#5»
 * · ô «Name: Clip 05». Nay: tiêu đề là tên (một lần), «#5» vào dòng trạng thái vì thẻ trên lane
 * in đúng «#5 Clip 05» (`SegmentCard`) — con số là cầu nối với thứ vừa bấm, không phải danh tính
 * thứ hai; chip «sẽ nén lại» cũng vào dòng ấy; ô Name RIÊNG bỏ đi, đổi tên đi qua chính tiêu đề.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * 04/09 (SÁNG) — NHÓM PHẢI NHÌN THẤY ĐƯỢC, KHÔNG CHỈ ĐỌC THẤY ĐƯỢC
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Đại ca xem bản 2.0: «Panel Clip khi chọn clip bên Fast Cut nhìn vẫn rối, khó phân biệt từng
 * mục.» Ảnh chụp nói vì sao: tiêu đề section («Audio», «Colour», «Picture») và nhãn trường
 * («Fade in», «Stabilise») CÙNG một token `text-label-lc` 11 px xám, và giữa các section không
 * có ranh giới nào ngoài 16 px khoảng trắng — mắt không có chỗ nào để biết một mục kết thúc.
 *
 * Ba việc sửa, đều là HÌNH DẠNG chứ không phải hành vi (không một action store nào đổi):
 *   1. MỖI NHÓM LÀ MỘT KHỐI CHÌM `rounded-card bg-sunken p-3` (`LOP_NHOM`) — ranh giới bằng
 *      TONE STEP, đúng LUAT-GIAO-DIEN §4 «không hairline trong thẻ». 12 px giữa nhóm, 8 px trong nhóm.
 *   2. TIÊU ĐỀ NHÓM = `text-body-md text-ink` + một glyph 14 px (tiêu đề nhóm trong
 *      inspector là body-md câu thường), qua `className` của `SectionLabel` — tailwind-merge
 *      trong `cn()` cho token người gọi THẮNG token mặc định `label-lc`. Nhãn trường giữ nguyên
 *      token của primitive (Field: `label-lc` 11/500 xám · Slider/SettingRow: `body` 13/400), nên
 *      tiêu đề nhóm khác nhãn trường ở CẢ cỡ, cân nặng, mực và glyph.
 *   3. THỨ TỰ: Tên + Giữ (danh tính) → Âm thanh → Hình → Màu → (thẻ kế) Phụ đề. Hình đứng TRƯỚC
 *      Màu vì (a) đó là thứ tự chuỗi lọc `planAddIns`, và (b) Màu là nhóm duy nhất CO GIÃN
 *      (bảng cả kho LUT + hai ô mẫu) — nhóm co giãn đứng cuối để control cố định không bị đẩy.
 * `data-clip-nhom="clip|tieng|hinh|mau"` là hợp đồng cho gate `check:cut:sidebar` (tầng B).
 *
 * ĐỔI TÊN = BẤM VÀO TIÊU ĐỀ (05/09; trước đó là một ô Name thường trực — chính ô ấy là lần lặp
 * thứ tư của danh tính). Bấm tiêu đề ⇒ một `<Input size="sm">` thế chỗ, tự lấy tiêu điểm; Enter
 * hoặc rời ô là ghi, Esc trả tên cũ. TÊN RỖNG KHÔNG ĐƯỢC GHI (cùng luật `handleSaveTag` của thẻ
 * timeline). Bản nháp gieo lại khi ĐỔI clip (`useEffect` theo `clip?.id`), không theo `clip.tag`;
 * đổi clip cũng ĐÓNG chế độ sửa — ô đang mở thuộc về clip cũ.
 *
 * File export ĐÚNG MỘT giá trị runtime (§I-bis-2 — Fast Refresh).
 */
import { DUONG_TOC_DO_MAU, TOC_DO_NAC, duongMauCua, duongTuyChinhMoi, rateCuaClip, type DiemTocDo, type IdDuongMau } from '../core/tocDo';
import { bangNhomGop } from '../core/nhomGop';
import { SuaDuongTocDo } from './SuaDuongTocDo';
import { MAT_NA_MAC_DINH, matNaCuaClip } from '../core/matNa';
import type { HinhMatNa, MatNa } from '../core/matNa';
import { diemTuHinh } from '../core/matNaTuDo';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, Ban, Circle, Columns2, Crosshair, Film, Gauge, Palette, PenTool, PersonStanding, Play, RotateCcw, Scissors, Snowflake, Sparkles, Square, SquareRoundCorner, Volume2 } from 'lucide-react';
import { TrangThaiTachNguoi } from './TrangThaiTachNguoi';
import { TrangThaiBamVat } from './TrangThaiBamVat';
import { useNangLucBamVat } from '../hooks/useNangLucBamVat';
import { batDauChamVat } from '../store/tachNguoi';
import {
  Button,
  Callout,
  Card,
  Field,
  InfoDot,
  Input,
  SectionLabel,
  SegmentedControl,
  SettingRow,
  Slider,
  Switch,
} from './ui';
import { DaiChiSo } from './DaiChiSo';
/* Khối MÀU (mũi F6) ở file riêng: nó mang một bảng cả kho LUT, một thanh trượt và hai ô mẫu dựng bằng
   ffmpeg — nhét vào đây là hai màn hình chồng nhau, và §I-bis-2 không cho. */
import { BangChonMau } from './BangChonMau';
import { OMauChuyenCanh } from './OMauChuyenCanh';
/* Nhóm «Hiệu ứng» (HM-KT-07) dựng từ sổ `cut/hieuUng/` — sổ rỗng thì không hiện. */
import { NhomHieuUngClip } from './NhomHieuUngClip';
import { HangMauNguonClip } from './HangMauNguonClip';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { sourceOf } from '../store/sources';
import { engine } from '../engine';
import { chayQuaDuoiNguon, displayProduct, segmentDuration } from '../core/segmentQueries';
import { doDaiDoanNguon } from '../core/segmentQueries';
/* GIỮ KHUNG (HM-FC-07): hai ô đọc/ghi số đã chuẩn hoá — cùng `chuanGiuKhung` mà store, con dấu và argv dùng. */
import { GIU_KHUNG_TOI_DA_SEC, coGiuKhung, giayGiuCuoi, giayGiuDau } from '../core/giuKhung';
import { doDaiFootageTrenThuoc } from '../core/segmentQueries';
import { dangKyBanDung, trangThaiBanDung, vuot2x } from '../services/banDungRamp';
import { formatSecondsToTimecode } from '../services/csvService';
import { formatDuration } from '../core/timecode';
import { segmentNeedsReencode } from '../types';
/* Phép chuẩn hoá hai núm da: MỘT phép cho con dấu (ô 19), cho `resolveClipAddIns` và cho bảng này. */
import { minDaCuaClip } from '../core/fingerprint';
/* Giá trị ĐANG KÉO đi thẳng vào lớp xem thử qua kênh riêng, không qua store — xem `xemThuTay.ts`. */
import { keoNum, nhaNum } from './xemThuTay';
import { KIEU_CHUYEN_CANH, type KhoaMinDa, type KieuChuyenCanh, type MucChongRung, type MucKhuOn } from '../engine/types';
import { Select } from '../../components/ui/Select';
/* Con số % cắt mép lấy TỪ BẢNG THAM SỐ, không chép tay. */
import { PHAN_TRAM_CAT_MEP } from '../engine/ffmpegArgs';

/** Tên người đọc của từng kiểu chuyển cảnh — khoá là câu tiếng Anh để `t()` tra. */
const TEN_CHUYEN_CANH: Record<KieuChuyenCanh, string> = {
  fade: 'Crossfade',
  dissolve: 'Dissolve',
  fadeblack: 'Fade through black',
  fadewhite: 'Fade through white',
  wipeleft: 'Wipe left',
  wiperight: 'Wipe right',
  slideleft: 'Slide left',
  slideright: 'Slide right',
  fadegrays: 'Fade through grey',
  hblur: 'Horizontal blur',
  smoothleft: 'Soft wipe left',
  smoothright: 'Soft wipe right',
  coverleft: 'Cover left',
  coverright: 'Cover right',
  revealleft: 'Reveal left',
  revealright: 'Reveal right',
  circleopen: 'Circle open',
  circleclose: 'Circle close',
  radial: 'Radial sweep',
  zoomin: 'Zoom-in blend',
  tim: 'Heart',
  loesang: 'Flash',
};

/**
 * BA NHÓM trong bộ chọn chuyển cảnh (HM-FC-13) — hai mươi tên trong một danh sách phẳng là cuộn mù.
 * `Record` theo kiểu nên thêm một tên mà quên xếp nhóm là `tsc` đỏ; thứ tự trong nhóm là thứ tự của
 * `KIEU_CHUYEN_CANH` (một nguồn).
 */
const NHOM_CUA_KIEU: Record<KieuChuyenCanh, 'hoa' | 'gat' | 'hinh'> = {
  fade: 'hoa',
  dissolve: 'hoa',
  fadeblack: 'hoa',
  fadewhite: 'hoa',
  fadegrays: 'hoa',
  hblur: 'hoa',
  wipeleft: 'gat',
  wiperight: 'gat',
  slideleft: 'gat',
  slideright: 'gat',
  smoothleft: 'gat',
  smoothright: 'gat',
  coverleft: 'gat',
  coverright: 'gat',
  revealleft: 'gat',
  revealright: 'gat',
  circleopen: 'hinh',
  circleclose: 'hinh',
  radial: 'hinh',
  zoomin: 'hinh',
  tim: 'hinh',
  loesang: 'hoa',
};
const NHOM_CHUYEN_CANH: ReadonlyArray<{ khoa: 'hoa' | 'gat' | 'hinh'; nhan: string }> = [
  { khoa: 'hoa', nhan: 'Blends' },
  { khoa: 'gat', nhan: 'Wipes and slides' },
  { khoa: 'hinh', nhan: 'Shape reveals' },
];

/**
 * MỘT NHÓM TRONG PANEL — khối chìm bo góc thẻ, 12 px lề, 8 px giữa các hàng bên trong.
 * `rounded-card` (20) chứ không `rounded-control` (12): khối này là một MẢNG của thẻ, không phải
 * một control; cùng bán kính với thẻ để góc trong nó song song với góc thẻ (LUAT-GIAO-DIEN §4 «radius nests»).
 * Cùng chuỗi ở `PhuDeInspector.tsx` — hai file, một hình; đổi ở đây thì đổi cả bên ấy.
 */
const LOP_NHOM = 'flex flex-col gap-2 rounded-card bg-sunken p-3';
/** Tiêu đề nhóm: 13/500, mực đậm — đè `label-lc`/`ink-soft` mặc định của `SectionLabel`. */
const LOP_TIEU_DE_NHOM = 'text-body-md text-ink';
/** Hàng công tắc nằm trên nền chìm: hover phải NỔI (surface), vì hover-sunken trên sunken là vô hình. */
const LOP_HANG_TREN_NEN_CHIM = 'hover:bg-surface';

/** Mẩu nghe thử dài bao nhiêu giây. Đủ nghe ra một câu nói; đủ ngắn để bấm lại không thấy phiền. */
const GIAY_NGHE_THU = 10;

/** Chuỗi hiện trong ô fade: 0 là ô trống chứ không phải «0» — không fade thì không có gì để đọc. */
/** Trạng thái THẬT của bản xem mượt clip ramp (`services/banDungRamp.ts`): chưa xong / không dựng được ⇒ khung xem phát theo nấc.
 *  Đường không vượt 2× không cần bản xem — không nói gì. */
function TrangThaiBanXem({ segId, duong }: { segId: string; duong: readonly DiemTocDo[] }) {
  const t = useT();
  const tt = useSyncExternalStore(dangKyBanDung, () => trangThaiBanDung(segId));
  if (!vuot2x(duong)) return null;
  return (
    <span className="text-caption text-ink-soft" data-ban-xem-ramp={tt ?? 'khong'}>
      {tt === 'xong' ? t('Smooth preview ready')
        : tt === 'dang' ? t('Preparing smooth preview… playing with speed steps meanwhile')
          : t('Preview plays with speed steps (may stutter when crossing 2×)')}
    </span>
  );
}

function chuFade(giay: number | null | undefined): string {
  return giay && giay > 0 ? String(giay) : '';
}

export function BangThuocTinhClip() {
  const t = useT();

  /* Selector một trường / tham chiếu sẵn có — luật `check:selectors`. */
  const segments = useStore((s) => s.segments);
  const selectedSegmentId = useStore((s) => s.selectedSegmentId);
  const videoDuration = useStore((s) => s.videoDuration);
  const updateSegment = useStore((s) => s.updateSegment);
  const toggleSegmentRetain = useStore((s) => s.toggleSegmentRetain);
  const setSegmentAudio = useStore((s) => s.setSegmentAudio);
  const setSegmentTocDo = useStore((s) => s.setSegmentTocDo);
  const setSegmentMatNa = useStore((s) => s.setSegmentMatNa);
  const setSegmentVideoFade = useStore((s) => s.setSegmentVideoFade);
  const setSegmentGiuKhung = useStore((s) => s.setSegmentGiuKhung);
  const setSegmentTransition = useStore((s) => s.setSegmentTransition);
  const tachAmThanh = useStore((s) => s.tachAmThanh);
  const sources = useStore((s) => s.sources);

  const clip = useMemo(
    () => segments.find((s) => s.id === selectedSegmentId) ?? null,
    [segments, selectedSegmentId],
  );
  /* Ô nhập tốc độ: chữ đang gõ sống ở đây, store chỉ nhận khi blur/Enter — cùng nếp ô fade. */
  const [nhapTocDo, datNhapTocDo] = useState<string | null>(null);
  const tocDoHienTai = clip ? rateCuaClip(clip) : 1;
  /* `WS-FAST-CUT-TIMELINE.md` §2.2: nam châm tắt + cú đổi làm clip lấn clip kế ⇒ store TỪ CHỐI (trả số giây lấn). Nhớ cú bị từ chối để mời
     Ripple — người dựng chủ ý bấm mới dời clip sau. Cú ghi được / đổi clip ⇒ dòng mời tắt. */
  type TocDoMuon = Parameters<typeof setSegmentTocDo>[1];
  const [thieuCho, datThieuCho] = useState<{ id: string; tocDo: TocDoMuon; giay: number } | null>(null);
  const ghiTocDo = (tocDo: TocDoMuon, tag?: string) => {
    if (!clip) return;
    const lan = setSegmentTocDo(clip.id, tocDo, tag);
    datThieuCho(lan > 0 ? { id: clip.id, tocDo, giay: lan } : null);
  };
  const datTocDo = (rate: number) => {
    if (!clip) return;
    datNhapTocDo(null);
    ghiTocDo({ rate, giuCaoDo: clip.tocDo?.giuCaoDo !== false });
  };
  /* MẶT NẠ (FC-4 nửa hai) — đọc qua `matNaCuaClip` để bảng và đường xuất nói CÙNG một con số. */
  const matNaHienTai = clip ? matNaCuaClip(clip.matNa) : null;
  const nangLucVat = useNangLucBamVat();
  const lyDoVat =
    nangLucVat.san || nangLucVat.chiTiet === 'dangHoi'
      ? t('checking the engine…')
      : nangLucVat.lyDo === 'thieuTrongSo'
        ? t('the object-selection weights (SAM 2.1) are not installed — download them in Config Hub › Retouch › Select region')
        : nangLucVat.lyDo === 'khongCoCo'
          ? t('this engine cannot track objects yet — update the engine')
          : t('the engine is not answering');
  const datHinhMatNa = (hinh: HinhMatNa) => {
    if (!clip) return;
    const goc = matNaHienTai ?? MAT_NA_MAC_DINH;
    /* HM-FC-24: đổi sang «Tự do» dựng dãy điểm từ CHÍNH hình đang có (elip ⇒ bốn điểm Bezier, chữ
       nhật ⇒ bốn góc) — mặt nạ không nhảy, người dựng uốn tiếp từ đó trên khung xem. */
    if (hinh === 'tuDo') {
      setSegmentMatNa(clip.id, { ...goc, hinh, diem: goc.diem ?? diemTuHinh(goc) });
      return;
    }
    /* HM-AI-27: «Người» ghi Ý ĐỊNH (một bước undo); `useTachNguoiTuDong` hỏi engine rồi gắn chuỗi bằng cửa
       trần. Mép mềm về 0 lần đầu: mép của model (lưới 256 phóng lên) đã mềm sẵn — feather 0,02 của elip mặc
       định ở đây là ~21 px ở 1080p, nhoè cả vai. */
    /* Chuỗi/gợi ý chỉ đi theo CHÍNH hình của chúng: đổi «Vật» ↔ «Người» mà mang chuỗi sang là vẽ mặt nạ của vật
       làm mặt nạ người. Bấm lại đúng ô đang chọn thì giữ nguyên. */
    const { chuoi, goiY, ...khung } = goc;
    const cungHinh = goc.hinh === hinh;
    if (hinh === 'nguoi') {
      setSegmentMatNa(clip.id, { ...khung, ...(cungHinh && chuoi ? { chuoi } : {}), hinh, feather: cungHinh ? goc.feather : 0 });
      return;
    }
    /* HM-AI-15: «Vật» ghi Ý ĐỊNH (một bước undo) rồi mở chế độ CHẤM trên khung xem; lượt bám chỉ chạy sau «Bám
       theo». Mép mềm về 0 lần đầu — cùng lẽ «Người» (mép của SAM đã mềm sẵn). */
    if (hinh === 'vat') {
      setSegmentMatNa(clip.id, cungHinh ? goc : { ...khung, hinh, feather: 0 });
      if (!cungHinh || !goiY) batDauChamVat(clip.id);
      return;
    }
    setSegmentMatNa(clip.id, { ...goc, hinh });
  };
  const vaMatNa = (patch: Partial<MatNa>) => {
    if (!clip || !matNaHienTai) return;
    setSegmentMatNa(clip.id, { ...matNaHienTai, ...patch });
  };
  /* ĐƯỜNG TỐC ĐỘ (HM-FC-08): preset ghi qua CÙNG `setSegmentTocDo` — luật `toc-do` chuẩn hoá đường và đặt `rate` =
     trung bình. «Không» = về 1×. Nút tốc độ hằng ở trên không mang `duong` ⇒ chọn 2× là bỏ ramp. */
  const duongHienTai = clip?.tocDo?.duong ?? null;
  const mauHienTai = duongMauCua(duongHienTai);
  const chonDuong = (id: string) => {
    if (!clip) return;
    datNhapTocDo(null);
    const mau = DUONG_TOC_DO_MAU.find((m) => m.id === (id as IdDuongMau));
    if (mau) ghiTocDo({ rate: 1, giuCaoDo: true, duong: mau.diem });
    else if (id === 'none') ghiTocDo(null);
    /* «Tuỳ chỉnh» (W03): clip đã có đường ⇒ giữ nguyên để sửa trên đồ thị; chưa có ⇒ đường khởi đầu từ tốc độ đang có. */
    else if (id === 'custom' && !duongHienTai) ghiTocDo({ rate: 1, giuCaoDo: true, duong: duongTuyChinhMoi(tocDoHienTai) });
  };
  const suaDuong = (duong: DiemTocDo[], tag?: string) => ghiTocDo({ rate: 1, giuCaoDo: true, duong }, tag);
  const ghiTocDoNhap = () => {
    if (nhapTocDo === null) return;
    const so = Number(String(nhapTocDo).replace(',', '.').replace('×', '').trim());
    datNhapTocDo(null);
    if (Number.isFinite(so) && so > 0) datTocDo(so);
  };
  /** Số thứ tự trên track, để tiêu đề bảng khớp với cái Đại ca vừa bấm. */
  const soThuTu = useMemo(
    () => (clip ? segments.filter((s) => !s.isSource).findIndex((s) => s.id === clip.id) + 1 : 0),
    [segments, clip],
  );

  const [banNhapTen, datBanNhapTen] = useState('');
  /** Tiêu đề đang ở chế độ sửa (05/09) — xem «ĐỔI TÊN = BẤM VÀO TIÊU ĐỀ» đầu file. */
  const [dangSuaTen, datDangSuaTen] = useState(false);
  /* Hai ô fade và thanh âm lượng giữ BẢN NHÁP: ghi store mỗi phím là ghi con dấu clip mỗi phím. */
  const [nhapFadeVao, datNhapFadeVao] = useState('');
  const [nhapFadeRa, datNhapFadeRa] = useState('');
  const [nhapHinhVao, datNhapHinhVao] = useState('');
  const [nhapHinhRa, datNhapHinhRa] = useState('');
  const [nhapGiuDau, datNhapGiuDau] = useState('');
  const [nhapGiuCuoi, datNhapGiuCuoi] = useState('');
  const [nhapAmLuong, datNhapAmLuong] = useState<number | null>(null);
  /* Giá trị ĐANG KÉO của một núm da — `null` khi không kéo, và khi ấy thanh đọc thẳng từ clip.
     Một ô cho CẢ BA núm (không phải ba ô): chỉ kéo được một núm một lúc, và ba ô là ba chỗ
     để quên dọn một cái. Cùng khuôn `nhapNum` của `BangChonMau`. */
  const [nhapDa, datNhapDa] = useState<{ khoa: KhoaMinDa; gia: number } | null>(null);
  /* NGHE THỬ — ba trạng thái: «đang dựng mẩu» phải nhìn thấy được, vì lượt ffmpeg mất một hai
     giây và một nút bấm xong không phản hồi gì là một nút người ta bấm lần thứ hai. */
  const [dangDungMau, datDangDungMau] = useState<'goc' | 'khu' | null>(null);
  const [loiNgheThu, datLoiNgheThu] = useState<string | null>(null);
  const theTieng = useRef<HTMLAudioElement | null>(null);
  /** ID của clip mà bản nháp đang thuộc về — đổi ID mới gieo lại, xem đầu file. */
  const idDaGieo = useRef<string | null>(null);
  useEffect(() => {
    const id = clip?.id ?? null;
    if (idDaGieo.current === id) return;
    idDaGieo.current = id;
    datBanNhapTen(clip?.tag ?? '');
    datDangSuaTen(false);
    datNhapFadeVao(chuFade(clip?.tiengVao));
    datNhapFadeRa(chuFade(clip?.tiengRa));
    datNhapHinhVao(chuFade(clip?.hinhVao));
    datNhapHinhRa(chuFade(clip?.hinhRa));
    datNhapGiuDau(chuFade(clip?.giuKhung?.dau));
    datNhapGiuCuoi(chuFade(clip?.giuKhung?.cuoi));
    datNhapAmLuong(null);
    /* Đổi clip là DỪNG mẩu đang phát: mẩu ấy là tiếng của clip CŨ. `!paused` trước `pause()` để
       jsdom (gate `check:cut:sidebar`) không in «Not implemented» ra log. */
    const el = theTieng.current;
    if (el && !el.paused) el.pause();
    datLoiNgheThu(null);
  }, [clip?.id, clip?.tag, clip?.tiengVao, clip?.tiengRa, clip?.hinhVao, clip?.hinhRa, clip?.giuKhung?.dau, clip?.giuKhung?.cuoi]);

  /* Clip KẾ trong cùng nhóm gộp — chỗ duy nhất một chuyển cảnh dựng được (xfade nối hai mảnh của
     MỘT file; store `setSegmentTransition` từ chối ca khác). Null ⇒ cuối nhóm / không trong nhóm. */
  const clipKeCungNhom = useMemo(() => {
    if (!clip?.mergeGroupId) return null;
    const cungNhom = bangNhomGop(segments).nhom.get(clip.mergeGroupId);
    if (!cungNhom) return null;
    const idx = cungNhom.findIndex((s) => s.id === clip.id);
    return idx >= 0 ? (cungNhom[idx + 1] ?? null) : null;
  }, [segments, clip?.id, clip?.mergeGroupId]);

  /* MỌI HOOK ĐỨNG TRÊN lối ra sớm — §I-bis-1. */
  if (!clip) return null;

  const ghiTen = () => {
    const sach = banNhapTen.trim();
    if (sach && sach !== clip.tag) updateSegment(clip.id, { tag: sach });
    else if (!sach) datBanNhapTen(clip.tag);
  };

  /**
   * KẸP FADE THEO ĐỘ DÀI CLIP (C-06, rà 05/09 đêm): ô nhận 100 s trên clip 6,5 s rồi màn hình nói
   * 100 mà file làm 6,5 (exporter kẹp thầm ở `sourceAudioSteps`) — hai dốc còn chồng nhau khi
   * In + Out > dài clip. Cùng luật với `fitFadePair` (lane nhạc) và `sourceAudioSteps`
   * (ffmpegArgs, chỉ đọc): ô ĐANG SỬA nhường phần còn lại sau ô kia, để ô kia không bị đổi sau lưng
   * người dùng. Kết quả kẹp ghi lại vào ô ngay (`chuFade`), nên màn hình và file nói cùng một số.
   */
  const kepTheoClip = (giay: number, kia: number, dai: number = segmentDuration(clip)): number =>
    Math.max(0, Math.min(giay, Math.max(0, dai - Math.max(0, kia))));

  /** Ghi một ô fade khi rời ô: chữ rỗng / không phải số ⇒ 0 (bỏ fade); âm ⇒ 0; vượt clip ⇒ kẹp. */
  const ghiFade = (o: 'tiengVao' | 'tiengRa', chu: string) => {
    const so = Number(chu.replace(',', '.'));
    /* HM-FC-07: fade TIẾNG sống trên phần footage (phần giữ im tiếng) — kẹp theo đúng số `sourceAudioSteps` kẹp. */
    const daiTieng = coGiuKhung(clip) ? doDaiFootageTrenThuoc(clip) : segmentDuration(clip);
    const giay = kepTheoClip(Number.isFinite(so) && so > 0 ? so : 0, (o === 'tiengVao' ? clip.tiengRa : clip.tiengVao) ?? 0, daiTieng);
    const moi = giay > 0 ? giay : null;
    if ((clip[o] ?? 0) !== giay) setSegmentAudio(clip.id, o === 'tiengVao' ? { tiengVao: moi } : { tiengRa: moi });
    (o === 'tiengVao' ? datNhapFadeVao : datNhapFadeRa)(chuFade(giay));
  };

  /** Fade HÌNH (dip-to-black) — cùng phép đọc với fade tiếng; ghi qua `setSegmentVideoFade` (ô 17). */
  const ghiFadeHinh = (o: 'hinhVao' | 'hinhRa', chu: string) => {
    const so = Number(chu.replace(',', '.'));
    const giay = kepTheoClip(Number.isFinite(so) && so > 0 ? so : 0, (o === 'hinhVao' ? clip.hinhRa : clip.hinhVao) ?? 0);
    const moi = giay > 0 ? giay : null;
    if ((clip[o] ?? 0) !== giay) setSegmentVideoFade(clip.id, o === 'hinhVao' ? { hinhVao: moi } : { hinhRa: moi });
    (o === 'hinhVao' ? datNhapHinhVao : datNhapHinhRa)(chuFade(giay));
  };
  /** Giữ khung một đầu (HM-FC-07): chữ rỗng / hỏng / âm ⇒ 0 (bỏ đầu ấy); kẹp 0…10 s — store chuẩn hoá lần cuối. */
  const ghiGiuKhung = (o: 'dau' | 'cuoi', chu: string) => {
    const so = Number(chu.replace(',', '.'));
    const giay = Math.min(GIU_KHUNG_TOI_DA_SEC, Number.isFinite(so) && so > 0 ? Math.round(so * 1000) / 1000 : 0);
    const cu = o === 'dau' ? giayGiuDau(clip) : giayGiuCuoi(clip);
    if (cu !== giay) setSegmentGiuKhung(clip.id, o === 'dau' ? { dau: giay } : { cuoi: giay });
    (o === 'dau' ? datNhapGiuDau : datNhapGiuCuoi)(chuFade(giay));
  };
  /** Chuyển cảnh sang clip kế: `none` = bỏ; đổi kiểu giữ độ dài đang có (mặc định 0,5 s). */
  const ghiChuyenCanh = (kieu: KieuChuyenCanh | 'none', giay?: number) => {
    if (kieu === 'none') { setSegmentTransition(clip.id, null); return; }
    setSegmentTransition(clip.id, { kieu, giay: giay ?? clip.chuyenCanhRa?.giay ?? 0.5 });
  };

  const quaDuoi = chayQuaDuoiNguon(clip, videoDuration);
  const sanPham = displayProduct(clip);
  const laClipThat = !clip.isSource && !clip.isGroup;
  /* Ba núm da ĐÃ GHI, đọc qua CHÍNH phép chuẩn hoá của con dấu (ô 19) và của `resolveClipAddIns`:
     một bản chép tay «núm nào coi như 0» ở đây là một chỗ để thanh trượt hiện 0 trong khi file ra
     mang một mắt lọc, hoặc ngược lại. */
  const daDaGhi = minDaCuaClip(clip);
  /* GHI MỘT NÚM. `null` khi núm cuối cùng về 0 — `{min: 0}` và vắng phải là CÙNG một trạng thái
     (luật K15 / ô 19), và giữ một object toàn số 0 trong file dự án là giữ một thứ chỉ để sau này
     ai đó so `!!clip.da` rồi sai. */
  const ghiDa = (khoa: KhoaMinDa, gia: number) => {
    const moi = { ...(daDaGhi ?? {}), [khoa]: Math.round(gia) };
    const conNum = Object.values(moi).some((v) => typeof v === 'number' && v > 0);
    updateSegment(clip.id, { da: conNum ? moi : null });
  };

  /* KHỬ ỒN (mũi F4): bốn nấc chứ không một công tắc — khử quá tay giết tiếng vọng nhà thờ trước
     khi giết tiếng gió. CHỐNG RUNG (mũi F10): cùng hình dạng, và hai cái giá phải nói ra màn hình
     (đọc hết clip một lượt ≈ 4,6× thời gian; cắt mép theo `PHAN_TRAM_CAT_MEP`). */
  const nacKhuOn: MucKhuOn | 'tat' = clip.khuOn ?? 'tat';
  const nacChongRung: MucChongRung | 'tat' = clip.chongRung ?? 'tat';
  const nguon = sourceOf(sources, clip);
  const duongNguon = nguon?.ref.path ?? null;
  /* Tắt tiếng THẮNG khử ồn, ở đây cũng như ở exporter (`resolveClipAddIns`). */
  const bitTatTieng = clip.isMuted === true;
  /* Xem khối chú thích ở hàng «Mute» bên dưới. Đọc THẲNG trường, không suy lại từ kho — một
     nguồn sự thật duy nhất cho cả app. */
  const daTachTieng = Boolean(clip.tiengTachSang);
  const ngheThuDuoc = typeof engine.ngheThuTieng === 'function' && !!duongNguon;
  /* MỘT chip «sẽ nén lại» ở header, hỏi đúng hàm mà lượt render hỏi — không phải bốn chip dưới
     bốn control cùng nói một câu. */
  const seNenLai = laClipThat && segmentNeedsReencode(clip);
  /* Dòng phụ dưới tiêu đề (2.7): ba mẩu, mẩu nào trống thì không in, nối bằng « · ». */
  const dongTrangThai = [
    soThuTu > 0 ? `#${soThuTu}` : t('Source'),
    sanPham || null,
    seNenLai ? t('will be re-encoded') : null,
  ]
    .filter((m): m is string => Boolean(m))
    .join(' · ');
  const amLuong = nhapAmLuong ?? Math.round((clip.amLuong ?? 1) * 100);

  const bonNac = [
    { value: 'tat', label: t('Off') },
    { value: 'nhe', label: t('Light') },
    { value: 'vua', label: t('Medium') },
    { value: 'manh', label: t('Strong') },
  ] as const;

  const ngheThu = async (ban: 'goc' | 'khu') => {
    if (!engine.ngheThuTieng || !duongNguon || dangDungMau) return;
    datDangDungMau(ban);
    datLoiNgheThu(null);
    try {
      const url = await engine.ngheThuTieng({
        inputPath: duongNguon,
        startSec: clip.startTime,
        /* Không nghe quá đuôi clip: một mẩu 10 giây trên một clip 4 giây là 6 giây của CẢNH SAU. */
        lengthSec: Math.min(GIAY_NGHE_THU, Math.max(0.5, doDaiDoanNguon(clip))),
        fx: ban === 'khu' && clip.khuOn ? { khuOn: clip.khuOn } : undefined,
      });
      if (!url) {
        datLoiNgheThu(t('This build cannot render a preview clip.'));
        return;
      }
      const el = theTieng.current;
      if (el) {
        el.src = url;
        await el.play().catch(() => undefined);
      }
    } catch (e) {
      datLoiNgheThu(e instanceof Error ? e.message : String(e));
    } finally {
      datDangDungMau(null);
    }
  };

  return (
    <Card
      padding="sm"
      /* `pb-3` (12) thay `p-4` dưới: thẻ Phụ đề đứng NGAY DƯỚI (cùng ngữ cảnh `clip`, tách file vì
         §I-bis-2) và mở đầu bằng `pt-0`, nên khe giữa nhóm cuối của thẻ này và nhóm đầu của thẻ
         ấy = 12 px — đúng nhịp giữa các nhóm, không phải 32 px của hai lề thẻ chồng nhau. */
      className="bg-transparent pb-3 shadow-none"
      /* Tiêu đề = TÊN CLIP đang chọn (danh tính, nói MỘT lần — nhãn trên đầu cột đã in «Clip»
         rồi), và tiêu đề CHÍNH LÀ ô đổi tên: bấm vào là sửa. Nút hiển thị thừa kế `text-title`
         của khung Card (preflight cho button `font: inherit`); `-mx-1 px-1` để chữ vẫn thẳng mép
         thẻ mà vùng hover có đệm. */
      title={
        dangSuaTen ? (
          <Input
            size="sm"
            type="text"
            autoFocus
            aria-label={t('Clip name')}
            data-clip-ten-o
            value={banNhapTen}
            onChange={(e) => datBanNhapTen(e.target.value)}
            /* Rời ô là ghi rồi đóng. Bấm sang clip khác vì thế lưu clip này rồi mới chọn clip kia. */
            onBlur={() => {
              ghiTen();
              datDangSuaTen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              /* Escape trả về tên cũ. Bộ phím tắt toàn app đứng yên khi tiêu điểm ở <input>. */
              if (e.key === 'Escape') {
                datBanNhapTen(clip.tag);
                datDangSuaTen(false);
              }
            }}
          />
        ) : (
          <button
            type="button"
            data-clip-ten
            title={t('Click to rename')}
            aria-label={t('Clip name')}
            onClick={() => datDangSuaTen(true)}
            /* `max-w-[calc(100%+0.5rem)]` chứ không `max-w-full` (05/09 đêm, rà C-02): wrapper tiêu đề
               của Card là `min-w-0` co theo nội dung — tức bằng bề NGOÀI của nút đã trừ `-mx-1`.
               `max-w-full` kẹp nút vào đúng bề ấy rồi `px-1` hai bên ăn mất 8 px chữ ⇒ «Clip…» dù
               panel còn rộng. Trần nới đúng 0.5rem = phần lề âm, nên bề ngoài của nút vẫn bằng wrapper
               và `truncate` vẫn làm việc khi tên dài thật. */
            className="-mx-1 block max-w-[calc(100%+0.5rem)] truncate rounded-chip px-1 text-left hover:bg-sunken focus-visible:bg-sunken"
          >
            {clip.tag}
          </button>
        )
      }
      tooltip={clip.tag}
      /* MỘT dòng trạng thái mờ thay cho hai chip: «#5» (số trên thẻ lane, để khớp với cái vừa bấm)
         · sản phẩm · «sẽ nén lại» (hệ quả, hỏi đúng hàm mà lượt render hỏi). Thanh nguồn: «Nguồn». */
      subtitle={dongTrangThai}
      actions={
        <>
          <InfoDot label={t('About this clip')} align="end">
            {t('Rename, keep or skip, and tune the sound, colour and picture of this one clip. Cutting, moving and trimming happen on the timeline.')}
          </InfoDot>
        </>
      }
    >
      {/* `gap-3` = 12 px GIỮA các nhóm; TRONG nhóm là `gap-2` = 8 px (`LOP_NHOM`). Hai bậc khác nhau
          là thứ làm mắt đọc ra «nhóm» trước khi đọc chữ. */}
      <div className="flex flex-col gap-3">
        {/* BA MỐC, MỘT HÀNG — chúng được SO VỚI NHAU chứ không đọc rời. */}
        <DaiChiSo
          o={[
            { nhan: t('in'), giaTri: formatSecondsToTimecode(clip.startTime) },
            { nhan: t('out'), giaTri: formatSecondsToTimecode(clip.endTime) },
            { nhan: t('length'), giaTri: formatDuration(segmentDuration(clip)), tone: 'blue' },
          ]}
        />

        {/* ── NHÓM 1 · DANH TÍNH: giữ/bỏ ────────────────────────────────────────────────────
            KHÔNG có tiêu đề nhóm: tiêu đề của nó chính là tên clip trên header, và nhãn đầu cột
            đã in «Clip» — một chữ «Clip» thứ ba là chữ trùng đứng trên chữ trùng. Ô Name từng
            đứng đây đã dời lên chính tiêu đề (05/09, lỗi 2.7) — tên clip in MỘT lần. */}
        <section className={LOP_NHOM} data-clip-nhom="clip">
          {/* GIỮ / BỎ — công tắc là `SettingRow`; cái nút mang `data-clip-keep-toggle` (gate tra) là
              control bên phải, nên hook giữ nguyên tên mà hàng vẫn là một hàng thiết lập chung. */}
          <SettingRow
            label={t('Keep in export')}
            control={
              <button
                type="button"
                onClick={() => toggleSegmentRetain(clip.id)}
                aria-pressed={clip.isRetained}
                aria-label={t('Keep in export')}
                data-clip-keep-toggle
                className="inline-flex rounded-control"
              >
                <Switch name="" on={clip.isRetained} />
              </button>
            }
          />
        </section>

        {/* ── NHÓM 2 · ÂM THANH ─────────────────────────────────────────────────────────────
            Không hiện trên thanh master và section header: cả hai không phải clip xuất được,
            nên chúng không có «tiếng của mình» để lọc. */}
        {laClipThat && (
          <section className={LOP_NHOM} data-clip-nhom="tieng">
            <SectionLabel
              className={LOP_TIEU_DE_NHOM}
              icon={<Volume2 />}
              info={t('Fades and volume act on the clip\'s own sound; music underneath has its own handles on the timeline.')}
            >
              {t('Audio')}
            </SectionLabel>
            {/* `hover:bg-surface` thay `hover:bg-sunken` của primitive: hàng đang nằm TRÊN nền sunken,
                một cú rê chuột đổi sang chính màu nền là một cú rê chuột không ai thấy. */}
            {/* ═══ THIRD DOOR OF THE MUTE BUTTON (`docs/BAY-FAST-CUT.md` §C-48) ══════════════
                The mute control also exists on the clip card (speaker in the info row + the `•••`
                menu item). Missing this door once meant unmute here brought the source audio BACK,
                playing at the VIDEO's position — even where the ruler had no audio block.
                A clip whose audio was detached has NO audio left to turn on or off. Hide the whole
                row, not `disabled`: a grey switch still says «there is a muted sound here», when in
                fact there is none. The real switch lives on the audio block below the lane — on the
                object that holds the sound. */}
            {!daTachTieng && (
              <SettingRow
                label={t('Mute')}
                on={bitTatTieng}
                onToggle={() => updateSegment(clip.id, { isMuted: !bitTatTieng })}
                className={LOP_HANG_TREN_NEN_CHIM}
              />
            )}
            <Slider
              label={t('Volume')}
              value={amLuong}
              min={0}
              max={200}
              step={5}
              format={(v) => `${v}%`}
              disabled={bitTatTieng}
              /* Hợp đồng với gate `check:cut:sidebar` (FC-04, 06/09): thanh nhạc đã có
                 `data-nhac-volume` từ lâu, thanh của CLIP thì không — nên khi Đại ca báo «chỉnh
                 không hoạt động» không có một phép nào bấm được vào đúng cái thanh ấy. */
              data-clip-volume
              onChange={datNhapAmLuong}
              onCommit={(v) => {
                datNhapAmLuong(null);
                /* 100 % = không đổi ⇒ `null`, để con dấu ô 16 không coi «1» là một hiệu ứng. */
                setSegmentAudio(clip.id, { amLuong: v === 100 ? null : v / 100 });
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('Fade in')} htmlFor={`fade-vao-${clip.id}`}>
                <Input
                  id={`fade-vao-${clip.id}`}
                  size="sm"
                  mono
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.25}
                  placeholder="0"
                  aria-label={t('Fade in')}
                  data-clip-fade-in
                  value={nhapFadeVao}
                  disabled={bitTatTieng}
                  onChange={(e) => datNhapFadeVao(e.target.value)}
                  onBlur={() => ghiFade('tiengVao', nhapFadeVao)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
              </Field>
              <Field label={t('Fade out')} htmlFor={`fade-ra-${clip.id}`}>
                <Input
                  id={`fade-ra-${clip.id}`}
                  size="sm"
                  mono
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.25}
                  placeholder="0"
                  aria-label={t('Fade out')}
                  data-clip-fade-out
                  value={nhapFadeRa}
                  disabled={bitTatTieng}
                  onChange={(e) => datNhapFadeRa(e.target.value)}
                  onBlur={() => ghiFade('tiengRa', nhapFadeRa)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
              </Field>
            </div>

            <Field
              label={t('Noise reduction')}
              info={t('Wind, air-con, the generator outside. Start at MEDIUM: too strong kills the room and the voice starts to sound like a phone call.')}
            >
              <SegmentedControl
                size="sm"
                fullWidth
                value={nacKhuOn}
                options={bonNac}
                onChange={(v) =>
                  /* `null` chứ không `undefined` khi tắt: zustand merge coi `undefined` là «không
                     đổi trường này», nên nút TẮT sẽ không tắt được gì. */
                  updateSegment(clip.id, { khuOn: v === 'tat' ? null : (v as MucKhuOn) })
                }
              />
            </Field>

            {bitTatTieng && clip.khuOn && (
              <Callout tone="warn" size="sm" title={t('This clip is muted')}>
                {t('The exported file carries no source audio at all, so there is nothing for the noise reduction to work on. Unmute the clip to hear it.')}
              </Callout>
            )}

            {/* NGHE THỬ A/B TRƯỚC KHI RENDER CẢ LÔ: một mẩu đã khử ồn nghe MỘT MÌNH lúc nào cũng
                «có vẻ ổn». Tách âm thanh đứng cùng hàng — cùng là việc của tiếng clip này. */}
            <div className="flex flex-wrap items-center gap-2">
              {ngheThuDuoc && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Play />}
                    disabled={dangDungMau !== null}
                    onClick={() => void ngheThu('goc')}
                  >
                    {dangDungMau === 'goc' ? t('Rendering...') : t('Original')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Play />}
                    disabled={dangDungMau !== null || !clip.khuOn || bitTatTieng}
                    onClick={() => void ngheThu('khu')}
                  >
                    {dangDungMau === 'khu' ? t('Rendering...') : t('Denoised')}
                  </Button>
                </>
              )}
              <Button
                size="sm"
                variant="secondary"
                icon={<Scissors />}
                className="ml-auto"
                disabled={bitTatTieng}
                title={t('Lift the clip\'s own sound onto the audio lane as its own track; the clip itself goes mute.')}
                onClick={() => tachAmThanh(clip.id)}
              >
                {t('Detach audio')}
              </Button>
            </div>

            {loiNgheThu && (
              <Callout tone="error" size="sm" title={t('The preview clip could not be made')}>
                {loiNgheThu}
              </Callout>
            )}

            {/* Thẻ phát ẩn: mẩu nghe thử là một file trong sân tạm, không phải thứ trên timeline. */}
            <audio ref={theTieng} preload="none" className="hidden" />
          </section>
        )}

        {/* ── NHÓM 2b · TỐC ĐỘ (FC-1, 10/09) ─────────────────────────────────────
            Rate cố định 0,25…4: thanh bốn nấc + ô nhập số + nút về 1× + công tắc giữ cao độ (mặc
            định BẬT). Đổi tốc độ KHÔNG đụng in/out nguồn: clip chỉ ngắn/dài đi trên timeline
            (`segmentDuration`), split/trim/waveform đi qua cùng một ánh xạ (`core/tocDo.ts`).
            Khác 1× là clip re-encode (badge ENC + `2×` trên thẻ). Không có reverse/ramp (FC-5). */}
        {laClipThat && (
          <section className={LOP_NHOM} data-clip-nhom="tocdo">
            <SectionLabel
              className={LOP_TIEU_DE_NHOM}
              icon={<Gauge />}
              info={t('Playback rate from 0.25× to 4×. The clip gets shorter or longer on the timeline; its source in/out points stay. Anything other than 1× re-encodes the clip.')}
            >
              {t('Speed')}
            </SectionLabel>
            <SegmentedControl<string>
              size="sm"
              fullWidth
              aria-label={t('Speed')}
              value={duongHienTai ? 'duong' : TOC_DO_NAC.includes(tocDoHienTai) ? String(tocDoHienTai) : 'custom'}
              options={[
                ...TOC_DO_NAC.map((r) => ({ value: String(r), label: `${r}×`, onClick: () => datTocDo(r) })),
                { value: 'custom', label: t('Custom'), onClick: () => datNhapTocDo(String(tocDoHienTai)) },
              ]}
            />
            <div className="flex items-center gap-2">
              <Input
                id={`toc-do-${clip.id}`}
                size="sm"
                mono
                inputMode="decimal"
                aria-label={t('Speed')}
                data-clip-toc-do
                value={nhapTocDo ?? String(duongHienTai ? Number(tocDoHienTai.toFixed(2)) : tocDoHienTai)}
                onChange={(e) => datNhapTocDo(e.target.value)}
                onBlur={() => ghiTocDoNhap()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
                className="w-24"
              />
              <span className="shrink-0 text-body text-ink-soft">×</span>
              <span className="min-w-0 flex-1 truncate text-caption text-ink-soft">
                {t('{sec} on the timeline', { sec: formatDuration(segmentDuration(clip)) })}
              </span>
              <Button
                size="sm"
                variant="ghost"
                icon={<RotateCcw />}
                disabled={tocDoHienTai === 1 && !duongHienTai}
                title={t('Back to normal speed')}
                onClick={() => datTocDo(1)}
              >
                1×
              </Button>
            </div>
            <SettingRow
              label={t('Keep pitch')}
              info={t('Voices keep their pitch when the speed changes. Off: pitch follows the speed, like a tape.')}
              on={clip.tocDo?.giuCaoDo !== false}
              disabled={tocDoHienTai === 1 || !!duongHienTai}
              onToggle={() => setSegmentTocDo(clip.id, { rate: tocDoHienTai, giuCaoDo: !(clip.tocDo?.giuCaoDo !== false) })}
              className={LOP_HANG_TREN_NEN_CHIM}
            />
            {thieuCho?.id === clip.id && (
              <div className="flex items-center justify-between gap-2" data-clip-toc-do-thieu-cho>
                <span className="min-w-0 text-caption text-warn-ink">
                  {t('Not enough room: the clip would run {sec} into the next one.', { sec: `${thieuCho.giay.toFixed(2)} s` })}
                </span>
                <Button size="sm" variant="secondary" className="shrink-0" data-clip-toc-do-ripple
                  title={t('Push every later clip along by the extra length; gaps between them stay.')}
                  onClick={() => {
                    setSegmentTocDo(clip.id, thieuCho.tocDo, undefined, true);
                    datThieuCho(null);
                  }}>
                  {t('Ripple')}
                </Button>
              </div>
            )}
            {/* HM-FC-08 · ĐƯỜNG TỐC ĐỘ — sáu preset (Concat học số, viết lại). Cùng nhóm Tốc độ vì cùng MỘT trường
                `tocDo`: một nguồn sự thật, chọn tốc độ hằng ở trên là bỏ đường. Hình, tiếng, phụ đề đi chung một đường
                (`core/tocDo.ts`); tiếng luôn giữ cao độ nên công tắc trên khoá khi có đường. */}
            <Field
              label={t('Speed ramp')}
              info={t('Changes speed inside the clip: slow at the key moment, normal around it. Picture, sound and subtitles follow one curve, and the sound keeps its pitch. Picking a fixed speed above turns the ramp off.')}
            >
              <Select
                size="sm"
                aria-label={t('Speed ramp')}
                data-clip-toc-do-duong
                value={mauHienTai ?? (duongHienTai ? 'custom' : 'none')}
                onChange={(e) => chonDuong(e.currentTarget.value)}
              >
                <option value="none">{t('None')}</option>
                {DUONG_TOC_DO_MAU.map((m) => (
                  <option key={m.id} value={m.id}>{t(m.ten)}</option>
                ))}
                <option value="custom">{t('Custom')}</option>
              </Select>
            </Field>
            {duongHienTai && (
              <div className="flex flex-col gap-1" data-clip-toc-do-do-thi>
                <SuaDuongTocDo duong={duongHienTai} onDoi={suaDuong} />
                <span className="text-caption text-ink-soft">
                  {t('Average {rate} · {sec} on the timeline', {
                    rate: `${Number(tocDoHienTai.toFixed(2))}×`,
                    sec: formatDuration(segmentDuration(clip)),
                  })}
                </span>
                <TrangThaiBanXem segId={clip.id} duong={duongHienTai} />
              </div>
            )}
          </section>
        )}

        {/* ── NHÓM 2b′ · GIỮ KHUNG (HM-FC-07) ────────────────────────────────────
            Đứng hình ở khung đầu/cuối, tối đa 10 s mỗi đầu. Cạnh Tốc độ vì cùng một loại: đổi BỀ DÀI trên
            thước mà không đụng in/out nguồn. Phần giữ im tiếng; nhạc/lớp phủ chạy theo thước. */}
        {laClipThat && (
          <section className={LOP_NHOM} data-clip-nhom="giukhung">
            <SectionLabel
              className={LOP_TIEU_DE_NHOM}
              icon={<Snowflake />}
              info={t('Holds the first or last frame for up to 10 seconds, like a freeze frame. The held part is silent; music and overlays keep playing along the timeline. The clip gets longer on the timeline and re-encodes.')}
            >
              {t('Freeze frame')}
            </SectionLabel>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('Hold first frame')} htmlFor={`giu-dau-${clip.id}`}>
                <Input
                  id={`giu-dau-${clip.id}`}
                  size="sm"
                  mono
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={GIU_KHUNG_TOI_DA_SEC}
                  step={0.5}
                  placeholder="0"
                  aria-label={t('Hold first frame')}
                  data-clip-giu-dau
                  value={nhapGiuDau}
                  onChange={(e) => datNhapGiuDau(e.target.value)}
                  onBlur={() => ghiGiuKhung('dau', nhapGiuDau)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
              </Field>
              <Field label={t('Hold last frame')} htmlFor={`giu-cuoi-${clip.id}`}>
                <Input
                  id={`giu-cuoi-${clip.id}`}
                  size="sm"
                  mono
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={GIU_KHUNG_TOI_DA_SEC}
                  step={0.5}
                  placeholder="0"
                  aria-label={t('Hold last frame')}
                  data-clip-giu-cuoi
                  value={nhapGiuCuoi}
                  onChange={(e) => datNhapGiuCuoi(e.target.value)}
                  onBlur={() => ghiGiuKhung('cuoi', nhapGiuCuoi)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
              </Field>
            </div>
            {coGiuKhung(clip) && (
              <span className="text-caption text-ink-soft">
                {t('{sec} on the timeline', { sec: formatDuration(segmentDuration(clip)) })}
              </span>
            )}
          </section>
        )}

        {laClipThat && <BangBienDoiClip clip={clip} />}

        {/* ── NHÓM 2c · MẶT NẠ (FC-4 nửa hai, 11/09) ────────────────────────────
            Bốn hình, toạ độ CHUẨN HOÁ 0…1 theo khung media (không theo khung xem: khung xem co
            giãn theo cửa sổ, file ra thì không). Mặt nạ đứng SAU màu và TRƯỚC chữ/logo trong
            chuỗi lọc — nó cắt HÌNH, không cắt chữ. Khung xem vẽ đúng hình học ấy, nên «xem thử
            không nói dối file ra» giữ được. Hình thứ năm «Tự do» (Bezier, HM-FC-24) sửa bằng tay nắm
            trên khung xem; nhiều mặt nạ một clip để đợt sau. */}
        {laClipThat && (
          <section className={LOP_NHOM} data-clip-nhom="matna">
            <SectionLabel
              className={LOP_TIEU_DE_NHOM}
              icon={<Scissors />}
              info={t('Keeps only the part of the picture inside the shape; the rest goes black. Captions and logos stay on top of it.')}
            >
              {t('Mask')}
            </SectionLabel>
            <SegmentedControl<string>
              size="sm"
              fullWidth
              aria-label={t('Mask')}
              data-clip-matna-hinh
              value={matNaHienTai?.hinh ?? 'none'}
              /* HM-FC-24: sáu hình không vừa một hàng chữ ở bề rộng mặc định 380 px (đo trên Chrome: «Tự do»
                 bị cắt; năm hình chữ cũng đã tràn ở 260 px) ⇒ glyph lucide 16 px + `title`/`aria-label`,
                 cùng khuôn ô canh lề chữ của `OverlayInspector`. Vừa cả bề rộng sàn 200 px. */
              options={[
                { value: 'none', label: <Ban className="size-4" />, title: t('None'), 'aria-label': t('None'), onClick: () => setSegmentMatNa(clip.id, null) },
                { value: 'elip', label: <Circle className="size-4" />, title: t('Ellipse'), 'aria-label': t('Ellipse'), onClick: () => datHinhMatNa('elip') },
                { value: 'chuNhat', label: <Square className="size-4" />, title: t('Rectangle'), 'aria-label': t('Rectangle'), onClick: () => datHinhMatNa('chuNhat') },
                { value: 'boGoc', label: <SquareRoundCorner className="size-4" />, title: t('Rounded'), 'aria-label': t('Rounded'), onClick: () => datHinhMatNa('boGoc') },
                { value: 'tuyenTinh', label: <Columns2 className="size-4" />, title: t('Split'), 'aria-label': t('Split'), onClick: () => datHinhMatNa('tuyenTinh') },
                { value: 'tuDo', label: <PenTool className="size-4" />, title: t('Freeform'), 'aria-label': t('Freeform'), onClick: () => datHinhMatNa('tuDo') },
                { value: 'nguoi', label: <PersonStanding className="size-4" />, title: t('Person (found automatically)'), 'aria-label': t('Person (found automatically)'), onClick: () => datHinhMatNa('nguoi') },
                /* HM-AI-15: năng lực TRUNG THỰC — engine chưa biết bám hay máy chưa có trọng số SAM 2.1 ⇒ ô MỜ, lý do
                   nằm ngay trên nhãn (không tải gì tự động). Clip đã mang «Vật» thì ô vẫn hiện đang chọn. */
                {
                  value: 'vat',
                  label: <Crosshair className="size-4" />,
                  title: nangLucVat.san ? t('Object (tracked)') : t('Object (tracked) — unavailable: {reason}', { reason: lyDoVat }),
                  'aria-label': nangLucVat.san ? t('Object (tracked)') : t('Object (tracked) — unavailable: {reason}', { reason: lyDoVat }),
                  disabled: !nangLucVat.san && matNaHienTai?.hinh !== 'vat',
                  onClick: () => datHinhMatNa('vat'),
                },
              ]}
            />
            {matNaHienTai?.hinh === 'nguoi' ? <TrangThaiTachNguoi clip={clip} matNa={matNaHienTai} /> : null}
            {matNaHienTai?.hinh === 'vat' ? <TrangThaiBamVat clip={clip} matNa={matNaHienTai} nangLuc={nangLucVat} /> : null}
            {matNaHienTai?.hinh === 'tuDo' ? (
              /* Tự do không có ô số vị trí/cỡ: hình nằm ở các điểm, và điểm sửa trên khung xem
                 (components/TayNamMatNaTuDo.tsx). Một dòng nói cách cầm, không nút giả. */
              <p data-clip-matna-tudo-goi-y className="text-caption text-ink-soft">
                {t('Drag the points on the viewer (playhead on this clip). Click the outline to add a point, Option-click a point to remove it, double-click a point for a corner or a curve.')}
              </p>
            ) : null}
            {matNaHienTai ? (
              <>
                {matNaHienTai.hinh !== 'tuDo' && matNaHienTai.hinh !== 'nguoi' && matNaHienTai.hinh !== 'vat' ? (
                  <Slider kind="unipolar" label={t('Position X')} data-clip-matna-x
                    value={Math.round(matNaHienTai.x * 100)}
                    onChange={(v) => vaMatNa({ x: v / 100 })} />
                ) : null}
                {matNaHienTai.hinh !== 'tuyenTinh' && matNaHienTai.hinh !== 'tuDo' && matNaHienTai.hinh !== 'nguoi' && matNaHienTai.hinh !== 'vat' ? (
                  <>
                    <Slider kind="unipolar" label={t('Position Y')} data-clip-matna-y
                      value={Math.round(matNaHienTai.y * 100)}
                      onChange={(v) => vaMatNa({ y: v / 100 })} />
                    <Slider kind="unipolar" label={t('Width')} data-clip-matna-rong
                      value={Math.round(matNaHienTai.rong * 100)}
                      onChange={(v) => vaMatNa({ rong: Math.max(0.005, v / 100) })} />
                    <Slider kind="unipolar" label={t('Height')} data-clip-matna-cao
                      value={Math.round(matNaHienTai.cao * 100)}
                      onChange={(v) => vaMatNa({ cao: Math.max(0.005, v / 100) })} />
                  </>
                ) : null}
                {matNaHienTai.hinh === 'boGoc' ? (
                  <Slider kind="unipolar" label={t('Corner')} data-clip-matna-bogoc
                    value={Math.round((matNaHienTai.boGoc ?? 0.25) * 100)}
                    onChange={(v) => vaMatNa({ boGoc: v / 100 })} />
                ) : null}
                <Slider kind="unipolar" label={t('Feather')} data-clip-matna-feather
                  max={50}
                  value={Math.round(matNaHienTai.feather * 100)}
                  onChange={(v) => vaMatNa({ feather: v / 100 })} />
                <SettingRow
                  label={t('Invert')}
                  info={t('Keeps what is OUTSIDE the shape instead, and blacks out the inside.')}
                  on={matNaHienTai.dao === true}
                  onToggle={() => vaMatNa({ dao: matNaHienTai.dao ? undefined : true })}
                  className={LOP_HANG_TREN_NEN_CHIM}
                />
              </>
            ) : null}
          </section>
        )}

        {/* ── NHÓM 3 · HÌNH (mũi F10) ───────────────────────────────────────────────────────
            TRƯỚC màu trên màn hình từ 04/09 (sáng) — và cũng TRƯỚC nó trong chuỗi lọc
            (`planAddIns`: chống rung → LUT), nên thứ tự đọc thôi cãi thứ tự chạy. Lý do thứ hai
            là hình dạng: đây là nhóm có chiều cao CỐ ĐỊNH, còn nhóm Màu bung ra một bảng cả kho LUT
            và hai ô mẫu — nhóm co giãn đứng cuối để các control cố định không bị đẩy đi. */}
        {laClipThat && (
          <section className={LOP_NHOM} data-clip-nhom="hinh">
            <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<Film />}>
              {t('Picture')}
            </SectionLabel>
            {/* Màu nguồn (HM-FC-15/36) — hàng ĐẦU vì là mắt đầu chuỗi hình của file ra. */}
            <HangMauNguonClip clip={clip} />
            <Field
              label={t('Stabilise')}
              info={t('For handheld shots that wobble. This reads the whole clip once to measure the camera path, then cuts - so this clip takes about 4.6x as long as a normal one.')}
              /* CÁI GIÁ THỨ HAI — MÉP HÌNH, một dòng hint. Nấc NHẸ nói câu khác hẳn: `zoom=0`
                 nghĩa là không phóng để nuốt viền, nên chỗ máy giật mạnh sẽ LỘ VIỀN ĐEN. */
              hint={
                clip.chongRung
                  ? clip.chongRung === 'nhe'
                    ? t('No crop - a thin black edge can show where the camera jolts hardest.')
                    : t('Zoomed in {percent}%, so that much of every edge is cropped away.', {
                        percent: String(PHAN_TRAM_CAT_MEP[clip.chongRung]),
                      })
                  : undefined
              }
            >
              <SegmentedControl
                size="sm"
                fullWidth
                value={nacChongRung}
                options={bonNac}
                onChange={(v) =>
                  updateSegment(clip.id, { chongRung: v === 'tat' ? null : (v as MucChongRung) })
                }
              />
            </Field>
            {/* FADE HÌNH — dip-to-black hai đầu clip, không đổi thời lượng (lệnh 04/09). */}
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('Fade from black')} htmlFor={`hinh-vao-${clip.id}`}>
                <Input
                  id={`hinh-vao-${clip.id}`}
                  size="sm"
                  mono
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.25}
                  placeholder="0"
                  aria-label={t('Fade from black')}
                  data-clip-video-fade-in
                  value={nhapHinhVao}
                  onChange={(e) => datNhapHinhVao(e.target.value)}
                  onBlur={() => ghiFadeHinh('hinhVao', nhapHinhVao)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
              </Field>
              <Field label={t('Fade to black')} htmlFor={`hinh-ra-${clip.id}`}>
                <Input
                  id={`hinh-ra-${clip.id}`}
                  size="sm"
                  mono
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.25}
                  placeholder="0"
                  aria-label={t('Fade to black')}
                  data-clip-video-fade-out
                  value={nhapHinhRa}
                  onChange={(e) => datNhapHinhRa(e.target.value)}
                  onBlur={() => ghiFadeHinh('hinhRa', nhapHinhRa)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
              </Field>
            </div>
            {/* CHUYỂN CẢNH — chỉ trong nhóm gộp (xfade/acrossfade nối hai mảnh của MỘT file). */}
            {clip.mergeGroupId ? (
              <Field
                label={t('Transition to next clip')}
                info={t('Blends the end of this clip into the next clip of the same merge group; the join gets that many seconds shorter.')}
                hint={clipKeCungNhom ? undefined : t('Last clip of its group — nothing to blend into.')}
              >
                <div className="grid grid-cols-[1fr_5rem] gap-2">
                  <Select
                    size="sm"
                    aria-label={t('Transition to next clip')}
                    data-clip-transition
                    value={clip.chuyenCanhRa?.kieu ?? 'none'}
                    disabled={!clipKeCungNhom}
                    onChange={(e) => ghiChuyenCanh(e.currentTarget.value as KieuChuyenCanh | 'none')}
                  >
                    <option value="none">{t('None')}</option>
                    {NHOM_CHUYEN_CANH.map((nhom) => (
                      <optgroup key={nhom.khoa} label={t(nhom.nhan)}>
                        {KIEU_CHUYEN_CANH.filter((k) => NHOM_CUA_KIEU[k] === nhom.khoa).map((k) => (
                          <option key={k} value={k}>{t(TEN_CHUYEN_CANH[k])}</option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                  <Input
                    key={`${clip.id}:${clip.chuyenCanhRa?.giay ?? 0}`}
                    size="sm"
                    mono
                    type="number"
                    inputMode="decimal"
                    min={0.1}
                    step={0.25}
                    aria-label={t('Transition length')}
                    data-clip-transition-length
                    defaultValue={clip.chuyenCanhRa ? String(clip.chuyenCanhRa.giay) : ''}
                    disabled={!clip.chuyenCanhRa}
                    onBlur={(e) => {
                      const so = Number(e.currentTarget.value.replace(',', '.'));
                      if (clip.chuyenCanhRa && Number.isFinite(so) && so > 0) ghiChuyenCanh(clip.chuyenCanhRa.kieu, so);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                  />
                </div>
                {/* Ô XEM MẪU (HM-FC-13): khung xem lớn không vẽ được phần lớn các kiểu — ô này dựng mối
                    nối NÀY bằng chính mắt `xfade` của file ra. Chỉ khi đã có chuyển cảnh và có clip kế. */}
                {clip.chuyenCanhRa && clipKeCungNhom ? <OMauChuyenCanh clip={clip} ke={clipKeCungNhom} /> : null}
              </Field>
            ) : null}
          </section>
        )}

        {/* ── NHÓM 4 · DA (mũi DA 04/09) ─────────────────────────────────────────────────────
            ĐỨNG GIỮA «Hình» VÀ «Màu», và vị trí ấy là một BẤT BIẾN chứ không phải chỗ trống còn
            lại: nó đúng thứ tự chuỗi lọc của `planAddIns` (chống rung → MỊN DA → chỉnh màu →
            LUT), và thứ tự ấy có lý do vật lý — mặt nạ da đo Cb/Cr của khung CHƯA nhuộm, nên mọi
            phép dịch màu phải nằm SAU. Bảng này bày theo đúng thứ tự file ra được dựng, để người
            dựng đọc bảng là đọc được đường đi của hình.

            BA NÚM TỪ 05/09 — VÀ NÚM THỨ BA KHÔNG PHẢI CÁI ĐÃ BỎ. Núm «Sáng da» 04/09 đã dựng thật
            và đã đo: nó nâng L vùng da +5,5 nhưng kéo kết cấu tần cao xuống 84,6 % và đẩy lem
            biên lên 6,1 — tức nó BẾT (một phép mờ), và nó trùng việc với «Phơi sáng». Đo rồi bỏ.
            «Trắng da» hôm nay là nhánh `whiten` của GPUPixel nướng thành bảng 25³ (`trangDaLut.ts`)
            — một phép TRA BẢNG theo màu, không mờ, nên kết cấu giữ nguyên về mặt toán học, và chỉ
            trong mặt nạ da nên không trùng «Phơi sáng». Núm «Mịn da» cũng đổi nhân cùng ngày
            (port GPUPixel — xem `chuoiMinDa`): cùng «mịn 40» nay ra file khác byte, nên ô 19 con
            dấu băm nó dưới tên `min2` để clip cắt bằng nhân cũ được đánh dấu cắt lại. */}
        {laClipThat && (
          <section className={LOP_NHOM} data-clip-nhom="da">
            <SectionLabel
              className={LOP_TIEU_DE_NHOM}
              icon={<Sparkles />}
              info={t('Only the pixels this clip reads as skin are touched: hair, eyes, lips and the background keep every bit of the original. Skin is found from its own colour, so this runs before any colour grading.')}
            >
              {t('Skin')}
            </SectionLabel>
            {/* Cả ba núm ĐƠN CỰC 0…100 (`kind` mặc định): «một lượng», không phải «một chiều» —
                không có nghĩa nào cho «mịn âm». Dải tô xám theo LUẬT THANH TRƯỢT (đầu
                docs/LUAT-GIAO-DIEN.md); primitive lo phần ấy, ở đây không đặt màu nào.
                `nhapDa` giữ giá trị ĐANG KÉO để thanh chạy mượt; chỉ `onCommit` mới ghi vào store —
                mỗi lần ghi là một lần con dấu clip đổi và cả bảng vẽ lại. Khung xem lớn thì đổi
                THEO TAY qua kênh `xemThuTay` — không qua store. Ba thanh là MỘT bảng, để
                thêm núm thứ tư là thêm một dòng chứ không chép một khối. */}
            {(
              [
                ['min', 'Smooth skin'],
                ['deu', 'Even skin tone'],
                ['trang', 'Whiten skin'],
              ] as const
            ).map(([khoa, nhan]) => (
              <Slider
                key={khoa}
                label={t(nhan)}
                data-clip-da={khoa}
                value={nhapDa?.khoa === khoa ? nhapDa.gia : (daDaGhi?.[khoa] ?? 0)}
                onChange={(v) => {
                  datNhapDa({ khoa, gia: v });
                  keoNum({ clipId: clip.id, nhom: 'da', khoa, gia: v });
                }}
                onCommit={(v) => {
                  datNhapDa(null);
                  nhaNum();
                  ghiDa(khoa, v);
                }}
              />
            ))}
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw />}
              className="w-full"
              disabled={!daDaGhi}
              data-clip-da-reset
              /* `null`, không `{}`: một object rỗng và `null` phải cho CÙNG một con dấu (ô 19),
                 nhưng `{}` đi qua file dự án rồi quay lại là một khoá thừa không ai đọc. */
              onClick={() => updateSegment(clip.id, { da: null })}
            >
              {t('Reset skin')}
            </Button>
          </section>
        )}

        {/* ── NHÓM 4b · HIỆU ỨNG (HM-KT-07) — dựng từ sổ hiệu ứng video mới; sổ rỗng ⇒ không hiện. Trong
            file ra nó chạy SAU LUT, nhưng đứng TRƯỚC Màu vì Màu co giãn và phải đứng cuối (Q9). ── */}
        {laClipThat && <NhomHieuUngClip clip={clip} lopNhom={LOP_NHOM} lopTieuDe={LOP_TIEU_DE_NHOM} />}

        {/* ── NHÓM 5 · MÀU (mũi F6) — nhóm DUY NHẤT co giãn, nên đứng cuối (xem nhóm Hình). ── */}
        {laClipThat && (
          <section className={LOP_NHOM} data-clip-nhom="mau">
            <SectionLabel
              className={LOP_TIEU_DE_NHOM}
              icon={<Palette />}
              info={t('The same LUT library the photo workspace uses. A LUT changes every pixel, so the clip is re-encoded - it loses disk-speed copying.')}
            >
              {t('Colour & LUT')}
            </SectionLabel>
            <BangChonMau clip={clip} />
          </section>
        )}

        {clip.isGroup && (
          <Callout tone="warn" size="sm" title={t('Section header')}>
            {t('A section header spans the rows inside it, so exporting one would write that footage a second time.')}
          </Callout>
        )}

        {quaDuoi && (
          <Callout
            tone="error"
            size="sm"
            icon={<AlertTriangle />}
            title={t('Ends past the end of the source')}
          >
            {t('The master is {length} long, so everything after that is a frozen frame. Trim this clip or load the right master.', {
              length: formatSecondsToTimecode(videoDuration),
            })}
          </Callout>
        )}
      </div>
    </Card>
  );
}

