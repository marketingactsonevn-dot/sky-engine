/**
 * XOÁ WATERMARK — THANH HÀNH ĐỘNG TẠI CHỖ, CÙNG KHUÔN VỚI «DỰNG HIGHLIGHT» (04/09/2026).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * VÌ SAO — LỜI ĐẠI CA SÁNG 04/09, SAU KHI XEM BẢN 2.0 (ẢNH CHỤP), KHÔNG PHẢI GU CỦA AI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * «Remove watermark cần được design lại giống Build highlight; khi chọn Build highlight chỉ hiện
 * Build highlight, khi chọn Remove watermark chỉ hiện Remove watermark — hai chức năng không hoạt
 * động song song, chọn cái này thì tự đóng cái kia.»
 *
 * Bản 2.0: Highlight là một THANH ngang dưới khung xem trước (ô icon tròn · tên · Choose music ·
 * 15s/30s/60s/90s/All/Custom · Scan · Details · «Build reel» · ✕). Watermark là một KHUNG lớn
 * THAY khung xem trước: thanh tiêu đề riêng (tên · ? · Clean · ✕), khung hình, thanh tua, callout
 * «No watermark stood out» + Draw, hàng đợi — và một panel «Watermark» ở cột phải. Hai công cụ
 * đứng cạnh nhau, hai giải phẫu; mở cả hai cùng lúc thì ba chỗ nói về hai việc.
 *
 * NAY MỘT GIẢI PHẪU — thanh này chép ĐÚNG khuôn `HighlightBar` (đọc file ấy trước khi đổi bất kỳ
 * hàng nào ở đây; hai thanh phải giống nhau từng hàng):
 *
 *   ĐẦU        ô icon brand · tên câu thường · [chip clip i/n khi lô > 1] · Scan · Draw ·
 *              Fast pass | Quality pass · Strength · Details ▾ · «?» · «Clean (n)» · ✕
 *   CHI TIẾT   (sau Details) đệm · nhoè · giữ tiếng · độ nhạy · số khung — cùng bộ số Config Hub
 *              và ô sidebar `BangWatermark`, cùng cửa ghi `ghiThamSoWatermark` ⇒ không có bộ số
 *              thứ hai để lệch
 *   TRẠNG THÁI một `Callout sm` nói CẢ thành công lẫn lỗi: lý lịch vùng · lỗi quét NGUYÊN VĂN;
 *              «Bỏ qua clip này» đứng ở khe `actions` của nó. RIÊNG «không thấy gì»
 *              (04/09 chiều, Đại ca thử bản dev: «thông báo “Không có watermark nào nổi lên” đang
 *              rất to, chiếm mất một hàng — không cần to như vậy, không tách hàng riêng») là MỘT
 *              CHIP amber ngay cạnh nút Draw ở hàng ĐẦU, câu đầy đủ của máy dò nằm ở `title`;
 *              nút Skip đứng cạnh chip. Vẫn nói ra — chỉ không chiếm hàng.
 *   TÁC VỤ     MỘT chip trên chính hàng đầu (`data-wm-tacvu`: «i/n · 45 %» khi chạy, «n xong ·
 *              m hỏng» khi nghỉ) + thanh tiến độ mỏng + Retry/Stop/Clear dạng nút biểu tượng.
 *              Danh sách từng mục nằm trong KHAY `data-wm-khaytacvu`, ĐÓNG mặc định, mở bằng
 *              chính chip ấy; mỗi mục ĐÚNG MỘT hàng. Sổ sống trong Rust lâu hơn thanh này.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * FC-05 VÒNG 4 (05/09) — «UI NHẢY NHIỀU HÀNG, ĐẨY TIMELINE XUỐNG»
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Ảnh S2: một lô HAI mục chiếm NĂM hàng dưới hàng thao tác — dải «1 done · 0 failed · 1 left»
 * + Stop, rồi mỗi mục một hàng tên, một hàng dung lượng. Hàng thao tác vốn đã vừa một hàng;
 * thứ đẩy timeline xuống là khối tác vụ. Nay nó là một chip + một thanh mỏng TRÊN hàng ấy, và
 * khay chi tiết đóng mặc định. Cửa sổ hẹp: cụm giữa vẫn cuộn ngang (`overflow-x-auto`), không
 * gói xuống hàng hai, nên mọi chức năng còn dùng được mà chiều cao không đổi.
 *
 * Phần HÌNH (khung hình, hộp vùng kéo được, hộp nháp, thanh tua) ở lại TRÊN thẻ khung xem trước:
 * `WatermarkStage.tsx`. Hai mảnh chia trạng thái qua `store/duyetWatermark.ts`; thanh này là
 * «bộ điều khiển»: lượt dò, tai nghe hàng đợi, phím Esc, nút chính đều ở đây, ĐÚNG MỘT chỗ.
 *
 * HAI CÔNG CỤ LOẠI TRỪ NHAU: `congCu.congCuSanKhau`. Mở highlight là watermark đóng và ngược lại,
 * trong cùng một lượt `set` — xem đầu `store/congCu.ts`.
 *
 * NHỮNG GÌ KHÔNG ĐỔI (giữ nguyên HÀNH VI, chỉ đổi vỏ): sáu nhịp của Đại ca (chọn clip → bấm →
 * dò → THẤY VÙNG TRÊN PREVIEW → chỉnh → một nút xác-nhận-rồi-chạy); `luotWatermark` là con đếm
 * (bấm lại khi đang mở = dò lại theo vùng chọn mới); `xacNhanTatCa` không bịa vùng và nói ra con
 * số bị bỏ lại; mọi mục xin `staging` — bản sạch vào sân xem trước rồi `watermarkSwap` thay
 * nguồn, ⌘Z trả bản gốc, file thật chỉ ghi khi START_RENDER; lỗi engine vừa đứng ở Callout vừa
 * kêu thành toast.
 *
 * ⚠ File này export ĐÚNG MỘT giá trị runtime — §I-bis-2 (Fast Refresh).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eraser,
  RotateCcw,
  ScanSearch,
  SlidersHorizontal,
  Square,
  SquareDashed,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Callout, Chip, IconButton, InfoDot, Input, ProgressBar, SegmentedControl, Slider, Switch } from './ui';
import { cn } from './ui/cn';
import { useT } from '../../lib/i18n';
import { baseName } from '../../lib/pathParts';
import { formatBytes } from '../../lib/formatBytes';
import { useStore } from '../store/useStore';
import { sourceOf } from '../store/sources';
import { useCongCu } from '../store/congCu';
import { useDuyetWatermark } from '../store/duyetWatermark';
import { notify } from '../host';
import {
  clipTuNguon,
  coTheThuLai,
  demClipDaSach,
  demTrangThai,
  nguonChoLuot,
  nhanKetQuaDo,
  phanTramMuc,
  xacNhanDuoc,
  xacNhanTatCa,
  yeuCauChay,
  type ThamSoWatermark,
  type TomTatMuc,
} from '../core/watermark';
import {
  chayXoaWatermark,
  coEngineWatermark,
  donHangChoWatermark,
  doVungWatermark,
  dongBoHangCho,
  hangChoWatermark,
  huyWatermark,
  initWatermarkService,
  onWatermarkChange,
  thuLaiWatermark,
} from '../services/watermarkService';
import { ghiThamSoWatermark, useThamSoWatermark } from '../services/watermarkSettings';

/** Đọc một ô số nguyên không âm: chữ rỗng / không phải số ⇒ `null` (không ghi). */
function docSoNguyen(chu: string): number | null {
  if (chu.trim() === '') return null;
  const so = Math.round(Number(chu));
  return Number.isFinite(so) ? Math.max(0, so) : null;
}

/** Chip đọc được ở một liếc: quá `CHU_TOI_DA` ký tự thì cắt và thêm «…»; tên đầy đủ nằm ở `title`. */
const CHU_TOI_DA = 14;
function catNgan(chu: string): string {
  return chu.length > CHU_TOI_DA ? `${chu.slice(0, CHU_TOI_DA - 1)}…` : chu;
}

/** Quá ngần này clip thì hàng chip gập lại thành «+N» mở danh sách — một hàng chip 12 cái là một hàng không ai đọc. */
const CHIP_TOI_DA = 5;

export function WatermarkBar() {
  const t = useT();

  /* MỌI HOOK ĐỨNG TRÊN `if (!mo) return null` — §I-bis-1. */
  const mo = useCongCu((s) => s.watermarkMo);
  const luot = useCongCu((s) => s.luotWatermark);
  const dong = useCongCu((s) => s.dongWatermark);
  /* «Scan» = bấm lại nút trên thanh timeline: cùng con đếm, cùng effect, cùng vùng chọn mới. */
  const quetLai = useCongCu((s) => s.moWatermark);

  const clips = useDuyetWatermark((s) => s.clips);
  const idHienTai = useDuyetWatermark((s) => s.idHienTai);
  const dangDo = useDuyetWatermark((s) => s.dangDo);
  const loi = useDuyetWatermark((s) => s.loi);
  const tuChoi = useDuyetWatermark((s) => s.tuChoi);
  const batDauLuot = useDuyetWatermark((s) => s.batDauLuot);
  const datDangDo = useDuyetWatermark((s) => s.datDangDo);
  const datLoi = useDuyetWatermark((s) => s.datLoi);
  const datTuChoi = useDuyetWatermark((s) => s.datTuChoi);
  const capNhatClips = useDuyetWatermark((s) => s.capNhatClips);
  const chonClip = useDuyetWatermark((s) => s.chonClip);
  const doiClip = useDuyetWatermark((s) => s.doiClip);
  const boQuaClip = useDuyetWatermark((s) => s.boQuaClip);
  const veTay = useDuyetWatermark((s) => s.veTay);

  const [hang, setHang] = useState(hangChoWatermark);
  /* Bản ĐANG SỐNG: ô sidebar `BangWatermark`, Config Hub và hàng Chi tiết dưới đây ghi qua cùng
     một cửa; thanh này subscribe. `ref` để lượt dò (chạy trong effect theo `mo`) đọc bản lúc bấm. */
  const thamSo = useThamSoWatermark();
  const thamSoRef = useRef(thamSo);
  thamSoRef.current = thamSo;
  /** Chi tiết chỉ mở khi cần sửa đệm/nhoè/độ nhạy; mặc định giữ thanh một hàng — như Highlight. */
  const [chiTietMo, setChiTietMo] = useState(false);
  /** Danh sách đầy đủ của lô (khi lô > `CHIP_TOI_DA`), mở bằng nút «+N» — cùng khay với Chi tiết. */
  const [danhSachMo, setDanhSachMo] = useState(false);
  /* ══ KHAY TÁC VỤ — ĐÓNG MẶC ĐỊNH (FC-05 vòng 4, 05/09) ═══════════════════════════════════
     «UI nhảy thành nhiều hàng, chiếm nhiều chiều cao … Gom tiến trình/tác vụ thành trạng thái
     ngắn ngay trên hàng; chi tiết mở khi cần.» Ảnh S2: một lô HAI mục đã ăn NĂM hàng — dải tổng
     kết «1 done · 0 failed · 1 left», rồi mỗi mục một hàng tên + một hàng dung lượng. Nay tổng
     kết là MỘT chip trên hàng đầu (`data-wm-tacvu`) và danh sách nằm trong khay này, mở bằng
     chính chip ấy. Đóng mặc định: một lô đang chạy KHÔNG được tự đẩy timeline xuống. */
  const [tacVuMo, setTacVuMo] = useState(false);

  /* ══ TÊN CLIP TRÊN TIMELINE cho từng mục của lô (05/09, lỗi 2.6 của Đại ca) ═══════════════
     «Hiện tên file NGUỒN dài ngoằng … phải hiện tên clip đã đặt trên timeline.» Lô đi theo NGUỒN
     (`nguonChoLuot`: mỗi mục = một file), còn tên người dựng đặt nằm trên CLIP (`segment.tag`),
     và một nguồn có thể có nhiều clip. Luật đọc: clip ĐANG CHỌN của nguồn ấy thắng; không có thì
     mọi clip cắt từ nguồn ấy; không có clip nào (master chưa cắt) thì thanh master (tag = tên
     file). Nhiều clip ⇒ «Tên đầu +N», tên đầy đủ + tên file trong `title`. Đọc SỐNG từ store
     (không chụp lúc dò) để đổi tên trên timeline là chip đổi theo. */
  const segments = useStore((s) => s.segments);
  const sources = useStore((s) => s.sources);
  const selectedSegmentIds = useStore((s) => s.selectedSegmentIds);
  const nhanClip = useMemo(() => {
    const chon = new Set(selectedSegmentIds);
    const ra = new Map<string, { chip: string; day: string }>();
    for (const c of clips) {
      const cuaNguon = segments.filter((s) => !s.isGroup && sourceOf(sources, s)?.id === c.id);
      const clipThat = cuaNguon.filter((s) => !s.isSource);
      const uuTien = clipThat.filter((s) => chon.has(s.id));
      const ten = (uuTien.length > 0 ? uuTien : clipThat.length > 0 ? clipThat : cuaNguon).map((s) => s.tag);
      const dau = ten[0] ?? c.name;
      ra.set(c.id, {
        chip: ten.length > 1 ? `${catNgan(dau)} +${ten.length - 1}` : catNgan(dau),
        day: `${ten.length > 0 ? ten.join(' · ') : dau}\n${c.name}`,
      });
    }
    return ra;
  }, [clips, segments, sources, selectedSegmentIds]);

  const ghiXoa = (va: Partial<ThamSoWatermark['xoa']>) =>
    ghiThamSoWatermark({ ...thamSo, xoa: { ...thamSo.xoa, ...va } });
  const ghiDo = (va: Partial<ThamSoWatermark['do']>) =>
    ghiThamSoWatermark({ ...thamSo, do: { ...thamSo.do, ...va } });

  /* ══ MỘT LƯỢT DÒ ═════════════════════════════════════════════════════════════════════════
     Chạy khi `luot` tăng, tức MỖI LẦN bấm nút — kể cả lúc đang mở với một vùng chọn khác (xem
     docstring `congCu.ts`). Vùng chọn đọc bằng `getState()` chứ không bằng selector: một lượt dò
     phải chụp vùng chọn Ở KHOẢNH KHẮC BẤM và giữ nguyên nó. */
  useEffect(() => {
    if (!mo) return;

    const ts = thamSoRef.current;
    const st = useStore.getState();
    const ds = nguonChoLuot(st.sources, st.segments, st.selectedSegmentIds);
    const moi = ds.map((n) => ({ ...clipTuNguon(n), pha: 'dangDo' as const }));
    batDauLuot(moi);

    if (ds.length === 0) return;
    if (!coEngineWatermark()) {
      /* Bản web: không có ffmpeg nào để chạy. Nói thẳng MỘT lần (§I-9). */
      datLoi(t('Watermark cleanup runs FFmpeg over the file on disk, which the browser build cannot do.'));
      capNhatClips((cu) => cu.map((c) => ({ ...c, pha: 'hong' as const })));
      return;
    }

    let boQua = false;
    datDangDo(true);
    void doVungWatermark(ds.map((n) => n.path), ts.do)
      .then((ketQua) => {
        if (boQua) return;
        capNhatClips((cu) => nhanKetQuaDo(cu, ketQua, ts.thuCong));
      })
      .catch((e: unknown) => {
        if (boQua) return;
        /* Lệnh IPC NÉM là ca «không gọi được engine» — khác «engine trả lời là clip hỏng» (§I-9).
           MỌI clip lùi về pha `hong` với cùng câu ấy: không để chín clip đứng ở «đang dò» mãi. */
        const cau = e instanceof Error ? e.message : String(e);
        datLoi(cau);
        capNhatClips((cu) => cu.map((c) => (c.pha === 'dangDo' ? { ...c, pha: 'hong', ghiChu: cau } : c)));
      })
      .finally(() => {
        if (!boQua) datDangDo(false);
      });
    return () => {
      boQua = true;
    };
    // `t` cố tình KHÔNG nằm trong danh sách: đổi ngôn ngữ giữa lượt duyệt không được châm một
    // lượt dò thứ hai (mỗi lượt là n lần spawn ffmpeg). Các action của store là hằng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mo, luot]);

  /* ══ TAI NGHE HÀNG ĐỢI — sổ vẫn sống khi thanh này đóng (xem đầu `watermarkService.ts`). ══ */
  useEffect(() => {
    if (!mo) return;
    initWatermarkService();
    setHang(hangChoWatermark());
    const bo = onWatermarkChange(setHang);
    // Hỏi lại Rust một lần: tai nghe không bắt được thứ đã xảy ra trước khi nó được cắm (§N4).
    void dongBoHangCho().catch(() => {
      /* Không hỏi được thì bảng đứng ở ảnh chụp cũ — không vì thế mà chặn cả thanh. */
    });
    return bo;
  }, [mo]);

  /* ══ Esc thoát chế độ — cùng luật với mọi hộp thoại của Cut. ═════════════════════════════ */
  useEffect(() => {
    if (!mo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dong();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mo, dong]);

  const clipHienTai = useMemo(
    () => clips.find((c) => c.id === idHienTai) ?? null,
    [clips, idHienTai],
  );
  const chiSoHienTai = useMemo(
    () => clips.findIndex((c) => c.id === idHienTai),
    [clips, idHienTai],
  );
  /** Bao nhiêu clip sẽ thật sự được ghi ra nếu bấm nút chính NGAY BÂY GIỜ. */
  const soSeXoa = useMemo(() => clips.filter((c) => xacNhanDuoc(c)).length, [clips]);
  /* Bao nhiêu clip trong lô đang trỏ vào BẢN SẠCH của một lượt trước — xem `laBanSachLuotTruoc`.
     Con số này KHÔNG đi vào một guard nào: nó chỉ nuôi một chip và một câu tooltip. */
  const soDaSach = useMemo(() => demClipDaSach(clips), [clips]);
  const dem = useMemo(() => demTrangThai(hang.items), [hang.items]);
  const conViec = hang.running || dem.running > 0 || dem.pending > 0;
  /* Mục ĐANG chạy — con số duy nhất đáng đứng trên hàng đầu. Khi lô nghỉ, chip nói tổng kết. */
  const mucDangChay = useMemo(() => hang.items.find((m) => m.status === 'running') ?? null, [hang.items]);
  const phanTramChay = mucDangChay ? phanTramMuc(mucDangChay) : null;
  /** Nhãn chip tác vụ: đang chạy ⇒ «i/n · 45%»; nghỉ ⇒ «n xong · m hỏng». Câu đầy đủ ở `title`. */
  const nhanTacVu = conViec && hang.modelLoading
    ? /* Worker LaMa đang spawn + nạp model (~3 s, hoặc lâu hơn sau 90 s nghỉ — WM-03): nói
         thẳng thay vì để «0/4 · —%» đứng im như treo. */
      t('Loading the AI model…')
    : conViec
    ? t('{done}/{total} · {percent}%', {
        done: dem.done,
        total: hang.items.length,
        percent: phanTramChay === null ? '—' : Math.round(phanTramChay),
      })
    : t('{done} done · {failed} failed', { done: dem.done, failed: dem.failed + tuChoi.length });

  /* ══ MỘT NÚT: XÁC NHẬN TẤT CẢ RỒI CHẠY ══════════════════════════════════════════════════ */
  const xacNhanVaChay = useCallback(async () => {
    /* Tính TRƯỚC rồi mới ghi store, không nhét `notify` vào hàm cập nhật: React gọi hàm cập nhật
       HAI LẦN dưới StrictMode, và một tác dụng phụ trong đó là hai cái toast cho một cú bấm. */
    const kq = xacNhanTatCa(clips);
    capNhatClips(() => kq.clips);
    if (kq.boLai > 0) {
      // Nói ra con số bị bỏ lại — «xác nhận tất cả» mà im lặng bỏ qua ba clip là ba file người
      // dùng tưởng đã xong.
      notify('warn', t('{count} clip(s) still have no region — they were left out.', { count: kq.boLai }));
    }
    /* Mọi mục mang `staging: true` — bản sạch vào sân xem trước rồi `watermarkSwap` THAY nguồn. */
    const items = yeuCauChay(kq.clips);
    if (items.length === 0) {
      /* BÍT NGÕ CỤT IM LẶNG: nhánh này về lý thuyết không tới được (nút đã mờ), nhưng một `return`
         trần trên đường đi của cú bấm chính là hình dạng của bug «bấm mà không có gì xảy ra». */
      notify('warn', t('There is nothing to clean yet - no clip in this batch has a confirmed region.'));
      return;
    }
    datLoi(null);
    try {
      const nhan = await chayXoaWatermark(items, thamSo.xoa);
      datTuChoi(nhan.rejected);
      if (nhan.rejected.length > 0) {
        notify('warn', t('{count} clip(s) were rejected by the engine - see the reasons in the queue below.', { count: nhan.rejected.length }));
      }
    } catch (e) {
      const cau = e instanceof Error ? e.message : String(e);
      datLoi(cau);
      /* Lỗi engine không được chỉ nằm im trong thanh — nó phải kêu thành toast, vì người dùng có
         thể đang nhìn timeline chứ không nhìn thanh này. */
      notify('error', t('The watermark engine refused the batch: {error}', { error: cau }));
    }
  }, [capNhatClips, clips, datLoi, datTuChoi, t, thamSo.xoa]);

  if (!mo) return null;

  /** Nhãn một mục trong hàng — tên file, vì `sourcePath` đầy đủ dài hơn cả dòng. */
  const tenMuc = (m: TomTatMuc) => baseName(m.sourcePath);

  const nhanChinh = soSeXoa > 1 ? t('Clean ({count})', { count: soSeXoa }) : t('Clean');
  const loiTrangThai = loi ?? (clipHienTai?.pha === 'hong' ? (clipHienTai.ghiChu ?? '') : null);
  const ghiChuKhongThay = clipHienTai?.pha === 'khongThay'
    ? clipHienTai.ghiChu != null
      ? t(clipHienTai.ghiChu)
      : t('Nothing steady enough was found near the edges of this clip.')
    : null;
  /* «Không thấy gì» chỉ khi CHƯA có hộp nào (vẽ tay một hộp là có vùng rồi), không đang dò, không lỗi. */
  const khongThay =
    ghiChuKhongThay !== null && clipHienTai !== null && clipHienTai.regions.length === 0 && !dangDo && !loiTrangThai;

  /** «Bỏ qua clip này» — trong khe `actions` của dải Trạng thái, chỉ khi lô có hơn một clip. */
  const nutBoQua =
    clips.length > 1 ? (
      <Button
        size="sm"
        variant="ghost"
        onClick={boQuaClip}
        disabled={!clipHienTai}
        title={t('Leave this clip alone. Its file is not touched.')}
      >
        {t('Skip')}
      </Button>
    ) : undefined;

  return (
    <div
      /* KHÔNG `fixed inset-0`, KHÔNG `role="dialog"`, KHÔNG backdrop — một thẻ trong dòng chảy
         của trang, em của thẻ khung xem trước; timeline dưới nó vẫn sống. Chuỗi class là CHÍNH
         chuỗi của `HighlightBar` — hai thanh một khuôn. */
      data-testid="watermark-bar"
      className="mt-2 flex shrink-0 flex-col gap-3 rounded-card bg-canvas p-3 shadow-resting"
    >
      {/* ── ĐẦU: ô icon · tên câu thường · ngữ cảnh (clip · Scan · Draw · cách xoá · độ mạnh ·
          chi tiết) · «?» · nút chính · X. Cụm giữa tự cuộn ngang ở cửa sổ hẹp. */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-control-sm w-control-sm shrink-0 items-center justify-center rounded-control bg-brand text-on-brand">
          <Eraser className="size-4" />
        </span>
        <span className="shrink-0 text-title text-ink">{t('Remove watermark')}</span>

        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {/* NGỮ CẢNH «clip i/n»: một chip cho MỖI clip của lô — TÊN CLIP TRÊN TIMELINE
              (05/09, xem `nhanClip`), không phải tên file; `data-wm-clip`/`data-wm-pha`/`aria-pressed`
              là hook gate tra. Bấm là chuyển clip.

              MÀU CHIP (05/09, «nhãn vàng và tên dài làm rối»): chip ĐANG DUYỆT là `blue` + vòng brand
              — một chip nổi, không phải bốn chip vàng. Chip khác chỉ mang màu khi có việc phải nhìn:
              `red` = lỗi dò, `green` = đã có vùng; «không thấy gì» là trạng thái yên (neutral) —
              câu của nó đã có chip «Chưa thấy vùng — bấm Vẽ» ở cuối hàng cho clip đang duyệt.
              Quá `CHIP_TOI_DA` chip thì chỉ bày `CHIP_TOI_DA` (luôn gồm chip đang duyệt) + «+N». */}
          {clips.length > 1 ? (
            <>
              <IconButton
                size="sm"
                variant="secondary"
                onClick={() => doiClip(-1)}
                disabled={chiSoHienTai <= 0}
                title={t('Previous clip')}
                aria-label={t('Previous clip')}
              >
                <ChevronLeft />
              </IconButton>
              {(clips.length > CHIP_TOI_DA
                ? clips.filter((c, i) => i < CHIP_TOI_DA - 1 || c.id === idHienTai || (chiSoHienTai < CHIP_TOI_DA - 1 && i === CHIP_TOI_DA - 1))
                : clips
              ).map((c) => {
                const dangDuyet = c.id === idHienTai;
                return (
                  <button
                    key={c.id}
                    type="button"
                    data-wm-clip={c.id}
                    data-wm-pha={c.pha}
                    aria-pressed={dangDuyet}
                    title={nhanClip.get(c.id)?.day ?? c.name}
                    onClick={() => chonClip(c.id)}
                    className={cn('shrink-0 rounded-control', dangDuyet && 'ring-2 ring-brand')}
                  >
                    <Chip
                      size="micro"
                      tone={
                        dangDuyet
                          ? 'blue'
                          : c.pha === 'hong'
                            ? 'red'
                            : c.pha === 'daDo' || c.pha === 'daXacNhan'
                              ? 'green'
                              : 'neutral'
                      }
                    >
                      {nhanClip.get(c.id)?.chip ?? c.name}
                    </Chip>
                  </button>
                );
              })}
              {clips.length > CHIP_TOI_DA ? (
                <Button
                  size="sm"
                  variant={danhSachMo ? 'secondary' : 'ghost'}
                  data-wm-them
                  aria-expanded={danhSachMo}
                  onClick={() => setDanhSachMo((v) => !v)}
                  title={danhSachMo ? t('Hide the list') : t('Show all {count} clips in this batch', { count: clips.length })}
                >
                  {`+${clips.length - CHIP_TOI_DA}`}
                </Button>
              ) : null}
              <IconButton
                size="sm"
                variant="secondary"
                onClick={() => doiClip(1)}
                disabled={chiSoHienTai < 0 || chiSoHienTai >= clips.length - 1}
                title={t('Next clip')}
                aria-label={t('Next clip')}
              >
                <ChevronRight />
              </IconButton>
              <span className="shrink-0 text-caption text-ink-soft" title={clipHienTai ? nhanClip.get(clipHienTai.id)?.day : undefined}>
                {`${chiSoHienTai + 1} / ${clips.length}`}
              </span>
            </>
          ) : null}

          {/* Dò lại theo vùng chọn HIỆN TẠI của timeline — cùng cửa với nút trên thanh timeline. */}
          <Button
            size="sm"
            variant="secondary"
            icon={<ScanSearch />}
            onClick={quetLai}
            disabled={dangDo}
            title={t('Scan the selected clips again. Boxes you have drawn by hand are replaced by what the scan finds.')}
          >
            {dangDo ? t('Scanning…') : t('Rescan')}
          </Button>
          {/* Vẽ tay một hộp — lối ra của pha «không thấy gì», và cũng là cách thêm hộp thứ hai. */}
          <Button
            size="sm"
            variant="secondary"
            icon={<SquareDashed />}
            onClick={veTay}
            disabled={!clipHienTai || clipHienTai.width === 0 || dangDo}
            title={t('Put a box near the bottom-right corner and drag it onto the watermark')}
          >
            {t('Draw')}
          </Button>
          {/* HAI NẤC, VÀ GIÁ CỦA TỪNG NẤC NÓI RA (FC-05 vòng 4 — «lag»).
              Số đo 05/09 trên `Test Video00011.mp4` (720×1280 · 24 fps · 192 khung · vùng
              24×24): Nhanh = 0,4 s cả clip; Đẹp = 186,8 s (146/192 khung gọi model, 1,28 s một
              lượt, ~850 % CPU). Cả hai đều xoá sạch dấu theo phép đo trung vị thời gian. Nấc Đẹp
              KHÔNG chậm đi so với bản 29/08 — mã nó không đổi một dòng; nó vốn thế, và trước
              nay chưa chỗ nào nói ra. Người dùng chọn nấc thì phải biết mình chọn cái gì. */}
          <SegmentedControl<ThamSoWatermark['xoa']['method']>
            size="sm"
            value={thamSo.xoa.method}
            options={[
              {
                value: 'fast',
                label: t('Fast pass'),
                title: t('FFmpeg interpolates the box from its edges. Under a second per clip.'),
              },
              {
                value: 'quality',
                label: t('Quality pass'),
                title: t('AI repaints the box frame by frame. Minutes per clip, not seconds - about 20x the clip length on a moving background.'),
              },
            ]}
            onChange={(v) => ghiXoa({ method: v })}
          />

          {/* ĐỘ MẠNH ngay trên thanh: vẫn là primitive `Slider` (rãnh brand + núm trắng như mọi thanh
              của app — lệnh Đại ca 04/09 trưa «slider phải giống UI tổng»), nhưng ở dạng TRẦN
              (`hideValue`, không nhãn) để nằm gọn một hàng; nhãn và số đọc đứng hai bên. */}
          {/* ĐỘ MẠNH — thang THẬT là 0…100, không phải 1…100 (FC-05 vòng 4).
              `ThamSoXoa::default()` bên Rust đặt `strength: 0` và `kep()` chỉ chặn trần
              (`strength.min(100)`), nên 0 là một giá trị HỢP LỆ và là mặc định. Bản trước khai
              `min={1}`: núm bị ghim ngoài thang, số đọc «0» mà rãnh vẽ như đang ở 1 — đúng cái
              ảnh S2 cho thấy. Thêm nữa `strength` CHỈ đi vào `doiso::doi_so_xoa` (đường Nhanh);
              `lama::doi_so_lama` không nhận nó, nên ở nấc Quality kéo thanh này không đổi một
              pixel nào — nói ra trong `title` thay vì để người dùng kéo rồi ngồi đoán. */}
          <label className="flex shrink-0 items-center gap-2 text-caption text-ink-soft">
            {t('Strength')}
            <Slider
              hideValue
              className="w-24"
              data-wm-domanh
              min={0}
              max={100}
              step={1}
              value={thamSo.xoa.strength}
              onChange={(v) => ghiXoa({ strength: v })}
              aria-label={t('Strength')}
              title={
                thamSo.xoa.method === 'quality'
                  ? t('Extra blur over the patch. Fast pass only - Quality pass repaints the area and ignores it.')
                  : t('Extra blur over the patch. 0 leaves the interpolated pixels alone.')
              }
            />
            <span className="w-6 text-right text-mono-sm text-ink">{thamSo.xoa.strength}</span>
          </label>

          <Button
            size="sm"
            variant={chiTietMo ? 'secondary' : 'ghost'}
            icon={<SlidersHorizontal />}
            trailing={
              <ChevronDown className={chiTietMo ? 'rotate-180 transition-transform' : 'transition-transform'} />
            }
            onClick={() => setChiTietMo((open) => !open)}
            aria-expanded={chiTietMo}
            title={t('Padding, feather, audio and scan settings')}
          >
            {t('Details')}
          </Button>

          {/* ── TRẠNG THÁI, CUỐI HÀNG (lệnh Đại ca 04/09 trưa) ────────────────────────────────
              Trước: một dải `Callout` chiếm TRỌN MỘT HÀNG dưới thanh chỉ để nói «Scanning…», và
              chip «không thấy gì» chen vào GIỮA cụm nút. Cả hai đều sai một lẽ: trạng thái là thứ
              LIẾC, không phải thứ đọc — nó không đáng một hàng, và không được cắt ngang hàng thao
              tác. Nay mọi trạng thái không-phải-lỗi là MỘT chip ở cuối hàng, câu đầy đủ trong
              `title`; chỉ LỖI mới được một dải riêng (phải đọc nguyên văn để còn sửa). */}
          {clipHienTai && !loiTrangThai ? (
            khongThay ? (
              <>
                <Chip size="micro" tone="amber" data-wm-khongthay title={ghiChuKhongThay ?? undefined}>
                  {t('No region found - press Draw')}
                </Chip>
                {nutBoQua}
              </>
            ) : clipHienTai.regions.length > 0 ? (
              <>
              <Chip
                size="micro"
                tone="blue"
                data-wm-lylich
                title={clipHienTai.regions
                  .map((r) => `${r.w}×${r.h} @ ${r.x},${r.y} · ${r.auto ? t('AUTO') : t('ADJUSTED')} · ${t('{percent}% sure', { percent: Math.round(r.confidence * 100) })}`)
                  .join('\n')}
              >
                {t('{n} region(s)', { n: clipHienTai.regions.length })}
              </Chip>
              {/* «Bỏ qua clip này» đứng cạnh MỌI trạng thái, kể cả khi đã có vùng: gạt một clip
                  khỏi lô là thao tác của người dựng, không phải lối thoát của một lỗi. */}
              {nutBoQua}
            </>
            ) : dangDo ? null : (
              <>
                <Chip size="micro" tone="neutral" data-wm-chuacovung>
                  {t('No region yet')}
                </Chip>
                {nutBoQua}
              </>
            )
          ) : null}

          {/* ── LƯỢT XOÁ THỨ HAI TRÊN MỘT BẢN ĐÃ SẠCH ──────────────────────
              Bấm «Xoá watermark» lần hai KHÔNG dò lại file gốc: lượt một đã thay `ref.path`
              sang bản sạch trong sân xem trước và GIỮ NGUYÊN TÊN GỐC (`swapSourceMedia`, cố ý),
              nên trên màn không có một dấu hiệu nào — người dùng bấm Clean lần nữa là ngồi chờ
              trọn một lượt ffmpeg trên một file đã hết dấu. Ở nấc Đẹp đó là ~186,8 s một clip
              (số đo 05/09, `Test Video00011.mp4`), so với 0,4 s ở nấc Nhanh: đắt hơn ~490 lần.

              NÓI, KHÔNG CHẶN, và cũng KHÔNG một hàng riêng. Nút Clean giữ nguyên `disabled` —
              lượt hai là ca THẬT khi clip có dấu THỨ HAI, chặn cứng là giết ca ấy. Và luật của
              chính thanh này (lệnh Đại ca 04/09 trưa, xem cụm trạng thái ngay trên) là «chỉ LỖI
              mới được một dải riêng»; đây không phải lỗi, nên nó là MỘT chip cuối hàng — chiều
              cao thanh không đổi một pixel (`Chip` cao cố định, hàng này `overflow-x-auto`),
              đúng thứ vòng 4 vừa kéo từ 184 xuống 52 px. Câu đầy đủ nằm trong `title`, và câu
              rút gọn ĐÃ mang cái giá («re-runs the whole file») để không phải rê chuột mới biết. */}
          {soDaSach > 0 ? (
            <Chip
              size="micro"
              tone="amber"
              data-wm-dasach={soDaSach}
              title={t(
                '{count} clip(s) already play the cleaned copy of an earlier pass. Cleaning again re-runs the whole file (about 3 minutes per clip at Quality) even if nothing is left to remove - only continue if there is a second mark.',
                { count: soDaSach },
              )}
            >
              {t('{n} already cleaned - Clean re-runs the whole file', { n: soDaSach })}
            </Chip>
          ) : null}
        </div>

        {/* ── TÁC VỤ, MỘT CHIP TRÊN CHÍNH HÀNG NÀY (FC-05 vòng 4) ───────────────────────────
            Trước: một dải tổng kết + một khối danh sách LUÔN trải dưới thanh — ảnh S2 cho thấy
            hai mục ăn năm hàng và đẩy timeline xuống. Nay: chip mở/đóng khay (`aria-expanded`),
            một thanh tiến độ MỎNG cạnh nó khi đang chạy, và Stop/Retry/Clear đứng ngay đây —
            người dùng thấy đủ để quyết định mà không phải mở gì. */}
        {hang.items.length > 0 || tuChoi.length > 0 ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-wm-tacvu
              aria-expanded={tacVuMo}
              onClick={() => setTacVuMo((v) => !v)}
              title={t('{done} done · {failed} failed · {left} left', {
                done: dem.done,
                failed: dem.failed,
                left: dem.pending + dem.running,
              })}
              className="shrink-0 rounded-control"
            >
              <Chip size="micro" tone={dem.failed > 0 || tuChoi.length > 0 ? 'red' : conViec ? 'blue' : 'green'}>
                {nhanTacVu}
              </Chip>
            </button>
            {conViec ? (
              <ProgressBar
                size="sm"
                className="w-16"
                value={phanTramChay ?? undefined}
                indeterminate={phanTramChay === null}
              />
            ) : null}
            {coTheThuLai(hang.items) && (
              <IconButton
                size="sm"
                variant="secondary"
                onClick={() => void thuLaiWatermark()}
                title={t('Run the failed and cancelled items again')}
                aria-label={t('Run the failed and cancelled items again')}
              >
                <RotateCcw />
              </IconButton>
            )}
            {conViec && (
              <IconButton
                size="sm"
                variant="danger"
                onClick={() => void huyWatermark()}
                title={t('Stop the batch. Files already written stay; the half-written one is discarded.')}
                aria-label={t('Stop the batch. Files already written stay; the half-written one is discarded.')}
              >
                <Square className="fill-current" />
              </IconButton>
            )}
            {!conViec && hang.items.length > 0 && (
              <IconButton
                size="sm"
                variant="ghost"
                onClick={() => void donHangChoWatermark()}
                title={t('Clear the finished rows from this list. The files stay on disk.')}
                aria-label={t('Clear the finished rows from this list. The files stay on disk.')}
              >
                <Trash2 />
              </IconButton>
            )}
          </div>
        ) : null}

        {/* Chữ giải thích luồng + bộ số đang chạy cất trong chấm «?» (lệnh «bỏ đoạn chữ dài dưới
            panel») — vẫn đọc được bằng phím và trình đọc màn hình. */}
        <InfoDot label={t('About watermark cleanup')} align="end">
          <div className="flex flex-col gap-1.5 text-caption">
            <span>
              {t('Clean makes a preview copy of each clip inside the app and swaps it into the timeline - watch it in the preview and keep cutting. Undo restores the original; nothing is written to your folders until Start render.')}
            </span>
            <span>
              {t('Advanced settings: sensitivity {sensitivity}, padding {padding}px, strength {strength}, feather {feather}px, quality {quality}. Change them in the sidebar or the Config Hub.', {
                sensitivity: thamSo.do.sensitivity,
                padding: thamSo.xoa.paddingPx,
                strength: thamSo.xoa.strength,
                feather: thamSo.xoa.featherPx,
                quality: thamSo.xoa.quality,
              })}
            </span>
          </div>
        </InfoDot>
        <Button
          size="sm"
          variant="primary"
          icon={<Eraser />}
          onClick={() => void xacNhanVaChay()}
          disabled={soSeXoa === 0 || dangDo}
          title={
            soSeXoa === 0
              ? t('There is no region to confirm on this clip yet.')
              : soDaSach > 0
                ? /* Cái giá nói lại ĐÚNG ở nút gây ra nó — chip cuối hàng dễ liếc qua, tooltip
                     của chính nút này thì không. */
                  `${t('Clean {count} clip(s) and swap them into the timeline', { count: soSeXoa })}\n${t('{count} of them already play the cleaned copy of an earlier pass - cleaning again re-runs the whole file.', { count: soDaSach })}`
                : t('Clean {count} clip(s) and swap them into the timeline', { count: soSeXoa })
          }
        >
          {nhanChinh}
        </Button>
        <IconButton
          size="sm"
          variant="secondary"
          onClick={dong}
          /* ĐÓNG ≠ DỪNG: X chỉ đóng bảng, lô chạy tiếp trong Rust và chip trên header
             kể tiếp. Nút Dừng là ô vuông đỏ ở cụm tác vụ. Tooltip nói ra để không ai đóng bảng
             vì tưởng đó là cách huỷ. */
          title={conViec ? t('Close this panel — the batch keeps running in the background.') : t('Close')}
          aria-label={t('Leave watermark mode')}
        >
          <X />
        </IconButton>
      </div>

      {/* ── DANH SÁCH ĐẦY ĐỦ CỦA LÔ (sau «+N», chỉ khi lô > CHIP_TOI_DA) — cùng khay `bg-sunken`
          với hàng Chi tiết; mỗi hàng = tên clip trên timeline + tên file mờ; bấm là chuyển clip
          và đóng danh sách. Cùng kiểu hàng với danh sách LUT của `BangChonMau`. */}
      {danhSachMo && clips.length > CHIP_TOI_DA ? (
        <div data-wm-danhsach className="flex max-h-40 flex-col gap-0.5 overflow-y-auto rounded-control bg-sunken p-2">
          {clips.map((c) => {
            const nhan = nhanClip.get(c.id);
            const dangDuyet = c.id === idHienTai;
            return (
              <button
                key={c.id}
                type="button"
                data-wm-clip-ds={c.id}
                aria-pressed={dangDuyet}
                onClick={() => {
                  chonClip(c.id);
                  setDanhSachMo(false);
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded-control px-2 py-1 text-left transition-colors hover:bg-surface',
                  dangDuyet ? 'bg-surface text-ink' : 'text-ink-soft',
                )}
              >
                <span className="min-w-0 flex-1 truncate text-body">{nhan?.day.split('\n')[0] ?? c.name}</span>
                <span className="min-w-0 max-w-32 truncate text-caption text-ink-mute" title={c.name}>{c.name}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* ── CHI TIẾT (sau Details) — đệm · nhoè · giữ tiếng · độ nhạy · số khung. Cùng khay
          `bg-sunken` với hàng Chi tiết của Highlight. Cùng cửa ghi với Config Hub/sidebar. */}
      {chiTietMo ? (
        <div
          data-wm-chitiet
          className="flex min-w-0 flex-wrap items-center gap-2 rounded-control bg-sunken px-2.5 py-1.5 text-caption text-ink-soft"
        >
          <label className="flex items-center gap-1">
            {t('Padding (px)')}
            <Input
              size="sm"
              mono
              type="number"
              min={0}
              step={1}
              key={`pad-${thamSo.xoa.paddingPx}`}
              defaultValue={thamSo.xoa.paddingPx}
              onBlur={(e) => {
                const so = docSoNguyen(e.target.value);
                if (so !== null) ghiXoa({ paddingPx: so });
              }}
              className="w-16"
            />
          </label>
          <label className="flex items-center gap-1">
            {t('Feather (px)')}
            <Input
              size="sm"
              mono
              type="number"
              min={0}
              step={1}
              key={`fea-${thamSo.xoa.featherPx}`}
              defaultValue={thamSo.xoa.featherPx}
              onBlur={(e) => {
                const so = docSoNguyen(e.target.value);
                if (so !== null) ghiXoa({ featherPx: so });
              }}
              className="w-16"
            />
          </label>
          {/* Công tắc VẼ trong nút của người gọi (hợp đồng `<Switch>`): nút giữ handler + focus. */}
          <button
            type="button"
            aria-pressed={thamSo.xoa.keepAudio}
            onClick={() => ghiXoa({ keepAudio: !thamSo.xoa.keepAudio })}
            title={t('Off writes a silent clip')}
            className="inline-flex rounded-control"
          >
            <Switch name={t('Keep audio')} on={thamSo.xoa.keepAudio} />
          </button>
          <label className="flex items-center gap-2">
            {t('Sensitivity')}
            <Slider
              hideValue
              className="w-24"
              min={1}
              max={100}
              step={1}
              value={thamSo.do.sensitivity}
              onChange={(v) => ghiDo({ sensitivity: v })}
              aria-label={t('Sensitivity')}
            />
            <span className="w-6 text-right text-mono-sm text-ink">{thamSo.do.sensitivity}</span>
          </label>
          <label className="flex items-center gap-1">
            {t('Frames sampled')}
            <Input
              size="sm"
              mono
              type="number"
              min={1}
              step={1}
              key={`fr-${thamSo.do.sampleFrames}`}
              defaultValue={thamSo.do.sampleFrames}
              onBlur={(e) => {
                const so = docSoNguyen(e.target.value);
                if (so !== null && so > 0) ghiDo({ sampleFrames: so });
              }}
              className="w-16"
            />
          </label>
        </div>
      ) : null}

      {/* ── LỖI — thứ DUY NHẤT còn được một dải riêng (lệnh 04/09): câu của engine phải
          đọc được NGUYÊN VĂN thì mới sửa được. Mọi trạng thái khác đã là chip cuối hàng trên. */}
      {clipHienTai && loiTrangThai ? (
        <Callout tone="error" size="sm" title={t('This clip could not be scanned.')} actions={nutBoQua}>
          {loiTrangThai}
        </Callout>
      ) : !clipHienTai && loi ? (
        <Callout tone="error" size="sm">{loi}</Callout>
      ) : null}

      {/* ── KHAY TÁC VỤ — MỘT HÀNG MỖI MỤC, mở bằng chip trên hàng đầu (FC-05 vòng 4) ──────
          Tổng kết + Stop/Retry/Clear đã lên hàng đầu, nên ở đây chỉ còn từng mục. Mỗi mục ĐÚNG
          MỘT hàng: tên · thanh tiến độ mỏng (chỉ khi chạy) · dung lượng/lỗi · chip · nút. Bản
          trước cho mỗi mục hai–ba hàng (tên, rồi thanh, rồi dung lượng) — đó là chỗ chiều cao
          đi mất. Cùng khay `bg-sunken` với hàng Chi tiết. */}
      {tacVuMo && (hang.items.length > 0 || tuChoi.length > 0) && (
        <div data-wm-khaytacvu className="flex max-h-28 flex-col gap-0.5 overflow-y-auto rounded-control bg-sunken p-2">
          {tuChoi.map(([duong, viSao]) => (
            <Callout key={duong} tone="error" size="sm" title={baseName(duong)}>
              {viSao}
            </Callout>
          ))}

          {hang.items.map((m) => {
            const phanTram = phanTramMuc(m);
            return (
              <div
                key={m.clipId}
                data-wm-queue={m.clipId}
                data-wm-status={m.status}
                className="flex min-w-0 items-center gap-2 py-0.5"
              >
                <span className="min-w-0 flex-1 truncate text-caption text-ink" title={m.outputPath}>
                  {tenMuc(m)}
                </span>
                {m.status === 'running' && (
                  /* `totalUs = 0` là «không đo được thời lượng», không phải 0% — thanh không xác
                     định, không phải một con số bịa (`docs/BAY-FAST-CUT.md` §I-bis mục 11). */
                  <ProgressBar
                    size="sm"
                    className="w-20 shrink-0"
                    value={phanTram ?? undefined}
                    indeterminate={phanTram === null}
                  />
                )}
                {m.status === 'done' && m.bytes > 0 && (
                  /* Hàng xong chỉ còn Chip + dung lượng; `title` giữ đường sân tạm. */
                  <span className="shrink-0 text-caption text-ink-soft" title={m.outputPath}>
                    {formatBytes(m.bytes)}
                  </span>
                )}
                {m.status === 'failed' && m.error && (
                  <span className="min-w-0 max-w-64 truncate text-caption text-danger" title={m.error}>
                    {m.error}
                  </span>
                )}
                <Chip
                  size="micro"
                  tone={
                    m.status === 'done'
                      ? 'green'
                      : m.status === 'failed'
                        ? 'red'
                        : m.status === 'cancelled'
                          ? 'amber'
                          : 'blue'
                  }
                >
                  {m.status === 'pending'
                    ? t('Waiting')
                    : m.status === 'running'
                      ? t('WORKING')
                      : m.status === 'done'
                        ? t('DONE')
                        : m.status === 'failed'
                          ? t('FAILED')
                          : t('CANCELLED')}
                </Chip>
                {(m.status === 'failed' || m.status === 'cancelled') && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void thuLaiWatermark([m.clipId])}
                    title={t('Run this clip again')}
                    aria-label={t('Retry {name}', { name: tenMuc(m) })}
                  >
                    {t('Retry')}
                  </Button>
                )}
                {(m.status === 'pending' || m.status === 'running') && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void huyWatermark(m.clipId)}
                    title={t('Stop this clip')}
                    aria-label={t('Cancel {name}', { name: tenMuc(m) })}
                  >
                    {t('Cancel')}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
