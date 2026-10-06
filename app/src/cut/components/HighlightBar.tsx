/**
 * DỰNG HIGHLIGHT — DẢI HÀNH ĐỘNG TẠI CHỖ (mũi HL-UX, 29/08/2026).
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * FILE NÀY THAY `HighlightPanel.tsx` (đã xoá). VÌ SAO — LỜI ĐẠI CA, KHÔNG PHẢI GU CỦA AI
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Bản 3.5, dùng thật: «chế độ build highlight vẫn hiện ra pop-up nhìn rất khó chịu».
 *
 * Hộp thoại cũ là `fixed inset-0` + backdrop mờ, `max-w-xl`, năm thẻ Card xếp dọc, hỏi BẢY câu
 * trước khi cho bấm. Nó chắn đúng hai thứ mà người dựng cần nhìn trong lúc dựng highlight:
 * TIMELINE (bản nháp rơi xuống đó) và KHUNG XEM TRƯỚC (nghe nhạc có khớp cú cắt không). Một
 * công cụ che mất chính cái nó đang sửa là một công cụ phải bấm-đóng-mở liên tục.
 *
 * Nên nó theo ĐÚNG khuôn mà «Xoá watermark» vừa đi qua (mũi FC-UX 28/08, xem `WatermarkStage`):
 *
 *   1. KHÔNG MODAL, KHÔNG BACKDROP. Dải này là một thẻ nằm DƯỚI khung xem trước, cùng cột. Trong
 *      lúc nó mở, timeline vẫn thấy, vẫn kéo, vẫn đổi vùng chọn được — thứ một modal cấm.
 *   2. THAM SỐ SÂU RỜI SANG CONFIG HUB (`CutSettingsSection`): BPM gõ tay, lệch pha,
 *      âm lượng bed, fade đầu/cuối và giá trị custom mặc định. Chúng nhớ theo máy
 *      (`services/highlightSettings.ts`).
 *   3. Dải giữ quyết định CỦA LƯỢT HIỆN TẠI: nhạc optional · Music In/Out · độ dài · quét ·
 *      dựng. In/Out và custom seconds bắt buộc ở đây vì thay đổi theo từng bài/lượt, không phải
 *      cấu hình toàn máy.
 *   4. CÂU GIẢI THÍCH VÀO InfoDot, KHÔNG HIỆN THƯỜNG TRỰC — cùng lệnh «bỏ đoạn chữ dài dưới
 *      panel» mà watermark đã nhận. Con số đang chạy (BPM, độ tin cậy, số nhịp, tư liệu khả
 *      dụng) nằm trong đó, luôn đọc được, không chiếm chỗ.
 *
 * BỐN QUYẾT ĐỊNH CŨ CỦA MŨI C VẪN CÒN NGUYÊN GIÁ TRỊ và được giữ, chỉ đổi CHỖ:
 *   · `tinCay` vẫn hiện ra mặt (chip cạnh tên bài, không giấu trong log);
 *   · vẫn nói trước sẽ thay bao nhiêu clip, và một Undo là về như cũ;
 *   · beat engine không dậy vẫn có BPM tay; video-only không cần beat engine nhưng cần scan hình.
 *
 * QUYẾT ĐỊNH SỐ 3 CŨ THÌ ĐỔI, và đây là chỗ đổi quan trọng nhất của đợt này. Bản cũ ĐẶT bed lên
 * timeline mà KHÔNG gắn vào clip nào — lý do khi ấy: gắn nhạc ép clip re-encode. Hậu quả đo được
 * trên bản 3.5: bed thành MỒ CÔI, `buildExportPlan` nói «not attached to any clip, so it is not
 * mixed in anywhere», và người dựng render ra 17 mẩu video CÂM. Nay nhạc được GẮN, và cái giá
 * re-encode ấy KHÔNG còn: nhóm gộp trộn nhạc MỘT LẦN sau concat với `-c:v copy` (xem `BedMix`
 * ở `engine/types.ts`), tức hình không bị đụng tới một bit nào.
 *
 * ⚠ File này export ĐÚNG MỘT giá trị runtime (component) — luật §I-bis-2: export thêm hằng/hàm
 * là Vite Fast Refresh tải lại cả trang và mất cut list đang nằm trong RAM.
 *
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * HÌNH DẠNG — ĐO TRÊN TRÌNH DUYỆT THẬT, KHÔNG PHẢI NIỀM TIN (§I-bis mục 15 + mục 16)
 * ══════════════════════════════════════════════════════════════════════════════════════════
 * Dải là một THẺ ANH EM nằm dưới thẻ khung xem trước trong cùng cột flex, nên trong lúc nó mở,
 * khung xem trước THẤP ĐI đúng bằng chiều cao dải cộng `mt-2` — đó là chủ ý (đổi lấy chỗ cho
 * công cụ), không phải tai nạn. `VideoPlayer` đo lại bằng ResizeObserver sẵn có; không một lần
 * teardown media nào xảy ra (§I-bis-9).
 *
 * 5.5 bỏ `flex-wrap` ở toolbar chính: cụm giữa cuộn ngang khi hẹp, nên trạng thái mặc định vẫn
 * một hàng; In/Out/BPM/scan metrics nằm sau disclosure Details. Đo in-app browser 01/09/2026 tại
 * viewport 1280×720: thẻ 856×44 px, `scrollWidth === clientWidth`. Trạng thái có music và cửa sổ
 * desktop 1024 px vẫn thuộc checklist tay vì browser QA không nạp file media. Gate jsdom chỉ canh
 * không-modal và hành vi, vì jsdom không chạy layout.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  Music,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Callout, Chip, IconButton, InfoDot, ProgressBar, SegmentedControl } from './ui';
import { useT } from '../../lib/i18n';
import { useStore } from '../store/useStore';
import { useCongCu } from '../store/congCu';
import { newId } from '../core/id';
import { isDesktop, pickMedia, releaseWebMedia } from '../engine';
import {
  chiSoVaoNhac,
  keHoachNhip,
  luoiNhipDeu,
  nhipToiDaVua,
  raiTheoNhip,
  soNhipChoDoDai,
  TIN_CAY_NHIP_DEU,
  type PhanTichNhac,
} from '../core/nhip';
import {
  apDiemQuet,
  CANH_TOI_THIEU_GIAY,
  doanDaiNhat,
  dungNhapHighlight,
  hatGiongMoi,
  tuLieuKhaDung,
  ungVienTuClip,
  type CuaQuet,
  type UngVienCanh,
} from '../core/chonCanh';
import { doNhipTuFile, type KetQuaNhip } from '../services/nhipService';
import {
  useThamSoHighlight,
  THAM_SO_HIGHLIGHT_MAC_DINH,
  type DoDaiDichHL,
} from '../services/highlightSettings';
import { taoLuotQuet, type LuotQuet, type NguonQuet } from '../services/quetService';
import { apRanhCanh, type GoiYCat } from '../core/ranhCanh';
import { useGoiYCat } from '../store/goiYCat';

/** Nhạc người dựng vừa chọn cho lượt dựng này. Không vào store: nó chỉ sống trong dải. */
interface NhacDaChon {
  ten: string;
  url: string;
  path?: string;
}

function hienThiGiay(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function docGiayNhap(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '') return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export function HighlightBar() {
  const t = useT();

  // MỌI HOOK ĐỨNG TRÊN `if (!mo) return null` — luật §I-bis-1: một hook mọc dưới dòng ấy là
  // React ném «rendered fewer hooks» đúng lúc mở công cụ.
  const mo = useCongCu((s) => s.highlightMo);
  const dong = useCongCu((s) => s.dongHighlight);
  /* Esc ĐÓNG THANH — cùng luật với «Xoá watermark» (C-10, 05/09 đêm). Bản cũ chỉ bắt Escape trong
     ba ô nhập (trả bản nháp); tiêu điểm ở body thì không phím nào đóng được. Ô nhập vẫn giữ phím
     của nó: Escape trong <input>/<textarea> KHÔNG đóng thanh — đó là «huỷ sửa ô», không phải «thoát». */
  useEffect(() => {
    if (!mo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      dong();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mo, dong]);
  const soClip = useStore((s) => s.segments.length);
  // Selector trả THẲNG mảng trong store (không dựng object mới) — luật §I-bis-3.
  const sources = useStore((s) => s.sources);
  const thayBanDungHighlight = useStore((s) => s.thayBanDungHighlight);
  const deleteMusicTrack = useStore((s) => s.deleteMusicTrack);

  const [nhac, setNhac] = useState<NhacDaChon | null>(null);
  const [dangChon, setDangChon] = useState(false);
  const [dangDo, setDangDo] = useState(false);
  const [phanTich, setPhanTich] = useState<PhanTichNhac | null>(null);
  /** Độ dài bài nhạc, biết được ngay sau bước giải mã — kể cả khi engine từ chối dò nhịp. */
  const [thoiLuongNhac, setThoiLuongNhac] = useState(0);
  const [nhacInSec, setNhacInSec] = useState(0);
  const [nhacOutSec, setNhacOutSec] = useState(0);
  /** Draft string cho phép người dùng đi qua trạng thái rỗng/`10.` khi đang gõ. */
  const [nhacInDraft, setNhacInDraft] = useState('0');
  const [nhacOutDraft, setNhacOutDraft] = useState('0');
  const [dangSuaKhoangNhac, setDangSuaKhoangNhac] = useState(false);
  const [loiKhoangNhac, setLoiKhoangNhac] = useState<string | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [tin, setTin] = useState<string | null>(null);

  /* THAM SỐ SÂU đọc MỘT LẦN mỗi lượt mở — cùng lệ với Config Hub của watermark: mở Config Hub,
     đổi số, đóng, mở lại công cụ là thấy số mới. Không nghe `storage` event: hai cửa sổ app cùng
     lúc không phải ca có thật ở đây, và một listener cho một ca không có thật là một listener sẽ
     mục. */
  /* Bản ĐANG SỐNG (chuẩn hoá 04/09): ô sidebar `BangHighlight` và Config Hub ghi qua cùng một cửa,
     dải này subscribe — không còn «đọc một lần lúc mở». */
  const ts = useThamSoHighlight();
  const tsRef = useRef(ts);
  tsRef.current = ts;
  const [doDaiDich, setDoDaiDich] = useState<DoDaiDichHL>(
    THAM_SO_HIGHLIGHT_MAC_DINH.doDaiDich,
  );
  const [doDaiTuyChinh, setDoDaiTuyChinh] = useState(
    THAM_SO_HIGHLIGHT_MAC_DINH.doDaiTuyChinh,
  );
  const [doDaiTuyChinhDraft, setDoDaiTuyChinhDraft] = useState(
    String(THAM_SO_HIGHLIGHT_MAC_DINH.doDaiTuyChinh),
  );
  const [dangSuaDoDai, setDangSuaDoDai] = useState(false);
  const [loiDoDai, setLoiDoDai] = useState<string | null>(null);
  /** Chi tiết chỉ mở khi người dựng cần sửa range/xem số đo; mặc định giữ toolbar một hàng. */
  const [chiTietMo, setChiTietMo] = useState(false);

  /**
   * KHO TƯ LIỆU CỦA LƯỢT DỰNG — chụp MỘT LẦN lúc mở, không đọc lại từ store.
   *
   * Đây là chỗ dễ sai nhất của nút «Dựng lại» và nó sai IM LẶNG: sau lượt dựng đầu, timeline
   * KHÔNG còn là tư liệu gốc nữa mà chính là bản nháp 20 mẩu 2–4 s. Đọc lại store lúc dựng lại
   * là lấy bản nháp làm nguồn cho bản nháp — lượt hai chỉ còn cắt vụn lượt một, và không có gì
   * báo lỗi cả. Kho phải đứng yên suốt cả phiên công cụ.
   */
  const [kho, setKho] = useState<UngVienCanh[]>([]);
  /** Id các clip lượt dựng gần nhất đã ghi ra — để mở lại không chụp nhầm bản nháp. */
  const clipDaGhi = useRef<Set<string>>(new Set());
  /** Bed nhạc lượt trước; lượt sau xoá nó đi thay vì chồng thêm một bed nữa lên timeline. */
  const bedTruoc = useRef<string | null>(null);
  /* QUÊN BED CHỈ KHI NÓ ĐÃ ĐI THẬT (R05). `deleteMusicTrack` từ chối dải trên hàng tiếng KHOÁ; quên nó sau
     một cú xoá bị từ chối là lượt dựng sau thêm bed mới CẠNH bed cũ — hai bản nhạc phát đè nhau. Còn nhớ thì
     lượt sau hỏi `thayBanDungHighlight`, và nó từ chối trọn kèm lời nhắc mở khoá. */
  const conBed = (id: string): string | null => (useStore.getState().musicTracks.some((m) => m.id === id) ? id : null);
  const [daDung, setDaDung] = useState(false);

  /* QUÉT CHUYỂN ĐỘNG (V7) — Đại ca chốt: nút riêng + thanh tiến độ, không quét ngầm; không quét
     thì mọi thứ chạy y như trước (điểm quét của cả kho đứng ở 0 = CHƯA QUÉT). */
  const [dangQuet, setDangQuet] = useState(false);
  /** Phần trăm thật (đọc `time=` từ stderr ffmpeg); null = chưa biết tổng ⇒ thanh sọc. */
  const [tienDoQuet, setTienDoQuet] = useState<number | null>(null);
  const [tenDangQuet, setTenDangQuet] = useState('');
  /** Số cửa sổ đã đo của lượt quét gần nhất; null = kho hiện tại chưa quét. */
  const [soCuaQuet, setSoCuaQuet] = useState<number | null>(null);
  /** Số cắt cảnh lượt quét tìm thấy (HM-AI-14) — hiện cạnh số cửa đã chấm. */
  const [soCatQuet, setSoCatQuet] = useState(0);
  const [loiQuet, setLoiQuet] = useState<string | null>(null);
  const luotQuet = useRef<LuotQuet | null>(null);

  /* Chụp kho lúc MỞ. Nếu timeline đang là chính bản nháp vừa dựng (mọi clip đều do ta ghi) thì
     GIỮ kho cũ — người dựng mở lại để thử bố cục khác, không phải để lấy bản nháp làm nguồn. */
  useEffect(() => {
    if (!mo) return;
    const segments = useStore.getState().segments;
    const laBanNhap = segments.length > 0 && segments.every((s) => clipDaGhi.current.has(s.id));
    if (laBanNhap) return;
    setKho(ungVienTuClip(segments));
    setDaDung(false);
    bedTruoc.current = null;
    // Kho mới = điểm quét cũ không còn nói về đúng tư liệu ấy nữa — về trạng thái «chưa quét».
    setSoCuaQuet(null);
    setSoCatQuet(0);
    setLoiQuet(null);
  }, [mo]);

  /* Độ dài đích theo bản tham số đang sống: đổi ở sidebar là dải đổi theo, và ngược lại lúc mở. */
  useEffect(() => {
    if (!mo) return;
    setDoDaiDich(ts.doDaiDich);
    setDoDaiTuyChinh(ts.doDaiTuyChinh);
    setDoDaiTuyChinhDraft(hienThiGiay(ts.doDaiTuyChinh));
    setDangSuaDoDai(false);
    setLoiDoDai(null);
  }, [mo, ts.doDaiDich, ts.doDaiTuyChinh]);

  /* ĐÓNG DẢI LÀ DỪNG QUÉT. «Không quét ngầm» là quyết định của Đại ca: đóng công cụ
     rồi thì không còn ffmpeg nào decode 4K sau lưng họ. Huỷ không để lại rác — lượt quét không
     ghi gì ra đĩa. */
  useEffect(() => {
    if (mo || !luotQuet.current) return;
    luotQuet.current.huy();
    luotQuet.current = null;
  }, [mo]);

  /** Câu lý do cho từng kiểu thất bại — §I-9: mỗi nguyên nhân MỘT câu, không gộp thành «lỗi». */
  const noiLyDo = useCallback(
    (kq: Extract<KetQuaNhip, { ok: false }>): string => {
      switch (kq.lyDo) {
        case 'khongDocDuoc':
          return t('Could not read that audio file. Has it been moved or renamed?');
        case 'khongGiaiMaDuoc':
          return t('This build could not decode that audio format. Try an MP3, M4A or WAV.');
        case 'quaDai':
          return t('That track is longer than 10 minutes. Trim it, or pick a shorter one.');
        case 'khongGoiDuoc':
          return t('The engine is not answering, so beats cannot be detected. Fast Cut still works.');
        case 'khongCoCo':
          return t('This engine build has no beat detection. Update the engine to use it.');
        default:
          return t('Beat detection failed: {error}', { error: kq.chiTiet ?? '?' });
      }
    },
    [t],
  );

  const doNhip = useCallback(
    async (chon: NhacDaChon) => {
      setDangDo(true);
      setLoi(null);
      setPhanTich(null);
      const { ket, thoiLuong } = await doNhipTuFile(chon.path, chon.url);
      setThoiLuongNhac(thoiLuong);
      setNhacInSec(0);
      setNhacOutSec(thoiLuong);
      setNhacInDraft('0');
      setNhacOutDraft(hienThiGiay(thoiLuong));
      setDangSuaKhoangNhac(false);
      setLoiKhoangNhac(null);
      setDangDo(false);
      if (!ket.ok) {
        setLoi(noiLyDo(ket));
        return;
      }
      setPhanTich(ket.phanTich);
      // Máy đo được 0 nhịp là một câu trả lời hợp lệ («file này không có nhịp nào tìm thấy»),
      // không phải một lỗi — nói ra rồi để ô gõ tay BPM ở Config Hub làm nốt việc.
      if (ket.phanTich.nhip.length < 4) {
        setLoi(t('No steady beat was found in this track. Type a BPM by hand in the Config Hub to build anyway.'));
      }
    },
    [noiLyDo, t],
  );

  const chonNhac = useCallback(async () => {
    if (dangChon) return;
    setDangChon(true);
    try {
      const media = await pickMedia('audio');
      if (!media) return;                       // huỷ hộp chọn file KHÔNG phải lỗi, không báo gì
      if (bedTruoc.current) {
        deleteMusicTrack(bedTruoc.current);
        bedTruoc.current = conBed(bedTruoc.current);
      }
      if (nhac?.path) releaseWebMedia(nhac.path);
      const chon: NhacDaChon = { ten: media.name, url: media.url, path: media.path };
      setNhac(chon);
      setDaDung(false);
      await doNhip(chon);
    } catch (e) {
      setLoi(t('Could not open the audio picker: {error}', { error: String(e) }));
    } finally {
      setDangChon(false);
    }
  }, [dangChon, deleteMusicTrack, doNhip, nhac?.path, t]);

  /** Clear both the pending selection and the bed written by the preceding highlight build. */
  const xoaNhac = useCallback(() => {
    if (bedTruoc.current) {
      deleteMusicTrack(bedTruoc.current);
      bedTruoc.current = conBed(bedTruoc.current);
    }
    if (nhac?.path) releaseWebMedia(nhac.path);
    setNhac(null);
    setPhanTich(null);
    setThoiLuongNhac(0);
    setNhacInSec(0);
    setNhacOutSec(0);
    setNhacInDraft('0');
    setNhacOutDraft('0');
    setDangSuaKhoangNhac(false);
    setLoiKhoangNhac(null);
    setLoi(null);
    setTin(null);
    setDaDung(false);
    if (doDaiDich === 'nhac') setDoDaiDich('30');
  }, [deleteMusicTrack, doDaiDich, nhac?.path]);

  /**
   * MỘT LƯỢT QUÉT CHUYỂN ĐỘNG — tuần tự qua các nguồn mà kho ứng viên thật sự trỏ vào.
   *
   * Điểm quét trộn vào KHO (qua `apDiemQuet`, hàm thuần) chứ không vào store: nó là tri thức của
   * riêng phiên công cụ này về tư liệu, cùng vòng đời với chính `kho`. Huỷ giữa chừng thì BỎ CẢ
   * kết quả các nguồn đã xong — nửa kho có điểm nửa không là bảng xếp hạng thiên vị nguồn quét
   * trước, và người dựng không có cách nào nhìn ra điều đó từ bản nháp.
   */
  const batDauQuet = useCallback(async (): Promise<UngVienCanh[] | null> => {
    if (dangQuet || kho.length === 0) return null;

    // Khoá nguồn đúng như `apDiemQuet` sẽ tra: `uv.sourceId ?? ''`. Hai khoá có thể trỏ về cùng
    // một file (clip cũ không mang sourceId + clip mới mang id của chính nguồn chính) — quét
    // mỗi FILE một lần rồi gắn kết quả cho mọi khoá dùng nó, thay vì decode 4K hai lượt.
    const khoaCan = [...new Set(kho.map((uv) => uv.sourceId ?? ''))];
    const khoaTheoPath = new Map<string, string[]>();
    const nguon: NguonQuet[] = [];
    for (const khoa of khoaCan) {
      const entry = khoa === '' ? sources[0] : sources.find((e) => e.id === khoa);
      const path = entry?.ref.path;
      if (!entry || !path) continue;
      const cu = khoaTheoPath.get(path);
      if (cu) {
        cu.push(khoa);
        continue;
      }
      khoaTheoPath.set(path, [khoa]);
      nguon.push({ khoa, path, ten: entry.ref.name, giay: entry.probe?.durationSec ?? 0 });
    }
    if (nguon.length === 0) {
      setLoiQuet(t('No file paths are available to scan. Reload the sources from disk.'));
      return null;
    }

    setDangQuet(true);
    setLoiQuet(null);
    setTienDoQuet(0);
    setTenDangQuet(nguon[0].ten);
    const luot = taoLuotQuet();
    luotQuet.current = luot;
    const kq = await luot.chay(nguon, (phanTram, ten) => {
      setTienDoQuet(phanTram);
      setTenDangQuet(ten);
    });
    luotQuet.current = null;
    setDangQuet(false);
    if (!kq.ok) {
      // Huỷ là người dựng đổi ý, không phải lỗi — một câu bình thản, và kho ĐỨNG NGUYÊN nghĩa
      // là đường lùi «không quét thì y như cũ» vẫn sống.
      setLoiQuet(
        kq.lyDo === 'huy'
          ? t('The scan was cancelled — scene picking is unchanged.')
          : t('The scan failed: {error}', { error: kq.chiTiet ?? '?' }),
      );
      return null;
    }

    // Gắn kết quả cho MỌI khoá cùng file, rồi trộn vào kho bằng hàm thuần.
    const gop = new Map<string, CuaQuet[]>();
    // HM-AI-14: ranh cảnh + khung đen đo trong CÙNG lượt decode — ứng viên thu biên về cảnh chứa
    // tâm của nó, tâm rơi vào khung đen thì bỏ (`apRanhCanh`, thuần). Không có ranh ⇒ y như cũ.
    const gopRanh = new Map<string, GoiYCat>();
    // Cùng tri thức ấy cũng vào `useGoiYCat` (khoá theo ĐƯỜNG): thước + nam châm của timeline hiện mốc
    // ngay, nút «Gợi ý cắt» không phải decode file lần hai — một lượt quét, hai khách dùng.
    const ranhTheoDuong = new Map<string, GoiYCat>();
    let soCua = 0;
    let soCat = 0;
    for (const n of nguon) {
      const cua = kq.theoNguon.get(n.khoa);
      if (!cua) continue;
      soCua += cua.length;
      const ranh = kq.ranhTheoNguon.get(n.khoa);
      if (ranh) {
        soCat += ranh.cat.length;
        ranhTheoDuong.set(n.path, ranh);
      }
      for (const k of khoaTheoPath.get(n.path) ?? [n.khoa]) {
        gop.set(k, cua);
        if (ranh) gopRanh.set(k, ranh);
      }
    }
    const khoDaCham = apRanhCanh(apDiemQuet(kho, gop), gopRanh, CANH_TOI_THIEU_GIAY);
    setKho(khoDaCham);
    setSoCuaQuet(soCua);
    setSoCatQuet(soCat);
    useGoiYCat.getState().ghiKetQua(ranhTheoDuong);
    return khoDaCham;
  }, [dangQuet, kho, sources, t]);

  const huyQuet = useCallback(() => {
    luotQuet.current?.huy();
  }, []);

  /** Requested runtime before snapping the end to a beat. Video-only uses the same contract. */
  const doDaiYeuCau = useMemo(() => {
    if (doDaiDich === 'tuyChinh') return Math.min(3600, Math.max(3, doDaiTuyChinh));
    if (doDaiDich === 'nhac') {
      return nhac
        ? Math.max(0, nhacOutSec - nhacInSec)
        : Math.max(0, tuLieuKhaDung(kho));
    }
    return Number.parseInt(doDaiDich, 10);
  }, [doDaiDich, doDaiTuyChinh, kho, nhac, nhacInSec, nhacOutSec]);

  /** Chỉ commit khi cả hai đầu hợp lệ; tuyệt đối không clamp trong từng lần gõ phím. */
  const commitKhoangNhac = useCallback(() => {
    const vao = docGiayNhap(nhacInDraft);
    const ra = docGiayNhap(nhacOutDraft);
    if (vao === null || ra === null) {
      setLoiKhoangNhac(t('Type a valid number for both Music In and Out.'));
      return false;
    }
    if (vao < 0 || ra > thoiLuongNhac || vao >= ra) {
      setLoiKhoangNhac(
        t('Music In must be smaller than Out, inside the {seconds}s track.', {
          seconds: hienThiGiay(thoiLuongNhac),
        }),
      );
      return false;
    }
    setNhacInSec(vao);
    setNhacOutSec(ra);
    setNhacInDraft(hienThiGiay(vao));
    setNhacOutDraft(hienThiGiay(ra));
    setDangSuaKhoangNhac(false);
    setLoiKhoangNhac(null);
    setDoDaiDich('nhac');
    return true;
  }, [nhacInDraft, nhacOutDraft, t, thoiLuongNhac]);

  /** Custom seconds follows the same draft/commit contract as Music In/Out. */
  const commitDoDaiTuyChinh = useCallback(() => {
    const value = docGiayNhap(doDaiTuyChinhDraft);
    if (value === null || value < 3 || value > 3600) {
      setLoiDoDai(t('Custom duration must be between 3 and 3600 seconds.'));
      return false;
    }
    setDoDaiTuyChinh(value);
    setDoDaiTuyChinhDraft(hienThiGiay(value));
    setDangSuaDoDai(false);
    setLoiDoDai(null);
    return true;
  }, [doDaiTuyChinhDraft, t]);

  /**
   * The one beat grid used by preview, scene placement and the exported bed.
   * With music it is clipped to the explicit In/Out range. Without music a neutral 120-BPM edit
   * grid supplies natural cut lengths; scene quality comes from the footage scan, not from audio.
   */
  const luoi = useMemo<number[]>(() => {
    const dichPha = Number.isFinite(ts.phaTay) ? ts.phaTay : 0;
    if (!nhac) {
      const bpm = ts.bpmTay > 0 ? ts.bpmTay : 120;
      return luoiNhipDeu(bpm, 0, Math.max(4, doDaiYeuCau + 4));
    }

    let raw: number[];
    if (ts.bpmTay > 0) {
      raw = luoiNhipDeu(ts.bpmTay, dichPha, phanTich?.thoiLuong || thoiLuongNhac);
    } else if (!phanTich) {
      raw = [];
    } else {
      raw = dichPha === 0
        ? phanTich.nhip
        : phanTich.nhip.map((x) => x + dichPha).filter((x) => x >= 0);
    }
    // In/Out là biên thật của cửa sổ nhạc, không chỉ là bộ lọc beat. Nhờ hai mốc này, range
    // 10→20 luôn có đúng 10 giây dù beat gần nhất nằm ở 10.2 hoặc 19.8.
    return [
      nhacInSec,
      ...raw.filter((x) => x > nhacInSec + 1e-9 && x < nhacOutSec - 1e-9),
      nhacOutSec,
    ];
  }, [doDaiYeuCau, nhac, nhacInSec, nhacOutSec, phanTich, thoiLuongNhac, ts.bpmTay, ts.phaTay]);

  const dungDuoc =
    luoi.length >= 4 &&
    kho.length > 0 &&
    !dangDo &&
    !dangQuet &&
    !dangSuaKhoangNhac &&
    !loiKhoangNhac &&
    !(doDaiDich === 'tuyChinh' && (dangSuaDoDai || loiDoDai));

  const dichGiay = useCallback(
    (b0: number): number => {
      const conLaiTrenLuoi = Math.max(0, (luoi.at(-1) ?? 0) - (luoi[b0] ?? 0));
      return Math.min(doDaiYeuCau, conLaiTrenLuoi);
    },
    [doDaiYeuCau, luoi],
  );

  const dung = useCallback(
    (hatGiong: number, ungVienThayThe?: UngVienCanh[]) => {
      const ungVien = ungVienThayThe ?? kho;
      if (ungVien.length === 0 || luoi.length < 4) {
        setLoi(t('There is no usable footage on the timeline yet. Load a video first.'));
        return;
      }

      const phanTichDung: PhanTichNhac = phanTich ?? {
        bpm: 0,
        tinCay: 0,
        nhip: luoi,
        nhipManh: [],
        thoiLuong: luoi[luoi.length - 1],
      };
      const pha = Number.isFinite(ts.phaTay) ? ts.phaTay : 0;
      const nhipManhTrongKhoang = (ts.bpmTay > 0 ? [] : phanTichDung.nhipManh)
        .map((x) => x + pha)
        .filter((x) => x >= nhacInSec - 1e-9 && x <= nhacOutSec + 1e-9);
      const b0 = nhac
        ? 0
        : chiSoVaoNhac(
            { ...phanTichDung, nhip: luoi, nhipManh: nhipManhTrongKhoang },
            0,
          );
      const soNhip = soNhipChoDoDai(luoi, b0, dichGiay(b0));

      /* TRẦN NHỊP MỖI CẢNH ĐẾN TỪ TƯ LIỆU, KHÔNG TỪ THẨM MỸ — xem `nhipToiDaVua`. Kế hoạch xin
         một cảnh 8 nhịp (4 s ở 120 BPM) trong khi đoạn dài nhất chỉ 2 s thì lúc rải buộc phải
         cắt ngắn cảnh ấy, tức phá bất biến «điểm cắt rơi đúng nhịp», âm thầm. */
      const keHoach = keHoachNhip(soNhip, nhipToiDaVua(luoi, b0, soNhip, doanDaiNhat(ungVien)));
      const { moc, doDaiCanh } = raiTheoNhip(luoi, b0, keHoach);
      /* MỘT REEL = MỘT FILE + NHẠC GẮN VÀO NÓ (mũi HL-NHAC, 29/08). Id sinh TRƯỚC lượt rải vì
         chính các clip phải mang chúng — xem bất biến thứ tư ở docstring `dungNhapHighlight`. */
      const nhacId = newId('music');
      const nhomId = newId('gop');
      const ketQua = dungNhapHighlight(ungVien, moc, doDaiCanh, hatGiong, {
        nhomId,
        nhacId: nhac ? nhacId : undefined,
      });
      if (ketQua.clips.length === 0) {
        setLoi(t('Could not place a single scene — the footage is shorter than one beat.'));
        return;
      }

      const bpmDangDung = ts.bpmTay > 0 ? ts.bpmTay : (phanTich?.bpm ?? 0);
      const bed = nhac
        ? {
            id: nhacId,
            title: nhac.ten,
            audioUrl: nhac.url,
            sourcePath: nhac.path,
            startTime: 0,
            duration: ketQua.tongDoDai,
            // MỐC VÀO NHẠC. `sourceOffsetSec` nói phát TỪ ĐÂU trong file, `startTime` nói vẽ Ở
            // ĐÂU trên timeline — luật một-dòng của Cut, và đây đúng là chỗ dễ gán chéo nhất.
            sourceOffsetSec: nhacInSec,
            sourceDurationSec: phanTich?.thoiLuong || thoiLuongNhac,
            volume: ts.amLuong,
            isMuted: false,
            /* Fade KHÔNG còn suy từ độ dài reel như bản cũ (`min(1, tong/4)`): nay nó là tham số
               của người dựng ở Config Hub, và vẫn được kẹp vào độ dài dải ở `bedChoNhom` — kẹp ở
               chỗ DÙNG, một lần, thay vì hai công thức kẹp ở hai nơi. */
            fadeInSec: ts.fadeVao,
            fadeOutSec: ts.fadeRa,
            /* Nhịp ĐI THEO BED (xem `MusicTrack.bpm/nhip`): mở lại phiên/dự án là còn lưới,
               không phải giải mã và dò lại 21 MB. Ghi LƯỚI ĐANG DÙNG chứ không phải lưới engine
               trả về — nếu người dựng gõ tay BPM thì cái đang cắt là lưới của họ. */
            bpm: bpmDangDung,
            nhip: luoi,
          }
        : null;

      // MỘT BƯỚC HOÀN TÁC CHO CẢ LƯỢT DỰNG, và «dựng lại» THAY bed cũ chứ không chồng thêm — cả hai
      // luật sống ở `thayBanDungHighlight` (store), cùng chỗ với lời từ chối trọn khi hàng tiếng khoá (R05):
      // bed cũ trên hàng khoá không xoá được, dựng tiếp là HAI bed phát đè nhau.
      const ketQuaDat = thayBanDungHighlight({ bedCu: bedTruoc.current, clips: ketQua.clips, bed });
      if (ketQuaDat !== 'ok') {
        setTin(null);
        setLoi(
          ketQuaDat === 'bedCuKhoa'
            ? t('The music from the last build is on a locked audio track, so nothing was rebuilt. Unlock that track and build again.')
            : t('Every audio track is locked, so nothing was added. Unlock a track and try again.'),
        );
        return;
      }

      bedTruoc.current = bed ? bed.id : null;
      clipDaGhi.current = new Set(ketQua.clips.map((c) => c.id));
      setDaDung(true);
      setTin(
        nhac
          ? t('{count} clips laid on the beat, {seconds}s in total — one file, music unbroken. Press UNDO once to take it back.', {
              count: ketQua.clips.length,
              seconds: ketQua.tongDoDai.toFixed(1),
            })
          : t('{count} highlight clips selected from the footage scan, {seconds}s in one file. Press UNDO once to take it back.', {
              count: ketQua.clips.length,
              seconds: ketQua.tongDoDai.toFixed(1),
            }),
      );
      setLoi(
        ketQua.soCanhBoQua > 0
          ? // Không được im lặng: khe bỏ trống là một chỗ HỞ trên timeline, và với trần nhịp
            // tính bằng `nhipToiDaVua` thì nó lẽ ra không bao giờ xảy ra — thấy câu này là có
            // một giả định ở đâu đó đã sai, và người dựng phải biết trước khi họ render.
            t('{count} beat slots had no clip long enough — the timeline has that many gaps.', {
              count: ketQua.soCanhBoQua,
            })
          : ketQua.soLanDungLai > 0
            ? t('Not enough footage for {count} distinct scenes — {reused} of them reuse a clip.', {
                count: ketQua.clips.length,
                reused: ketQua.soLanDungLai,
              })
            : null,
      );
    },
    [
      dichGiay,
      kho,
      luoi,
      nhac,
      nhacInSec,
      nhacOutSec,
      phanTich,
      t,
      thayBanDungHighlight,
      thoiLuongNhac,
      ts.amLuong,
      ts.bpmTay,
      ts.fadeRa,
      ts.fadeVao,
      ts.phaTay,
    ],
  );

  /** Video-only builds scan first automatically; music-driven builds keep the optional scan button. */
  const dungTuDong = useCallback(async () => {
    const hatGiong = hatGiongMoi();
    if (!nhac && isDesktop && soCuaQuet === null) {
      const khoDaCham = await batDauQuet();
      if (!khoDaCham) return;
      dung(hatGiong, khoDaCham);
      return;
    }
    dung(hatGiong);
  }, [batDauQuet, dung, nhac, soCuaQuet]);

  /** Số cảnh và tổng thời lượng bản nháp SẼ ra — tính trước để dải nói thật, không hứa. */
  const xemTruoc = useMemo(() => {
    if (luoi.length < 4) return null;
    const b0 = nhac
      ? 0
      : chiSoVaoNhac(
          {
            bpm: 0,
            tinCay: 0,
            nhip: luoi,
            nhipManh: (ts.bpmTay > 0 ? [] : (phanTich?.nhipManh ?? []))
              .map((x) => x + (Number.isFinite(ts.phaTay) ? ts.phaTay : 0))
              .filter((x) => x >= nhacInSec - 1e-9 && x <= nhacOutSec + 1e-9),
            thoiLuong: 0,
          },
          0,
        );
    const soNhip = soNhipChoDoDai(luoi, b0, dichGiay(b0));
    // Cùng TRẦN NHỊP mà `dung()` sẽ dùng — bản xem trước nói một con số rồi lượt dựng ra một
    // con số khác là đúng loại nói dối nhỏ mà người ta thôi tin cả công cụ vì nó.
    const keHoach = keHoachNhip(soNhip, nhipToiDaVua(luoi, b0, soNhip, doanDaiNhat(kho)));
    const { moc, doDaiCanh } = raiTheoNhip(luoi, b0, keHoach);
    if (moc.length === 0) return null;
    return { soCanh: moc.length, tong: doDaiCanh.reduce((a, b) => a + b, 0) };
  }, [dichGiay, kho, luoi, nhac, nhacInSec, nhacOutSec, phanTich, ts.bpmTay, ts.phaTay]);

  if (!mo) return null;

  const chuaDuNhac = luoi.length < 4;
  const loiHienTai = loiKhoangNhac ?? loiDoDai ?? loi ?? loiQuet;

  return (
    <div
      /* KHÔNG `fixed inset-0`, KHÔNG `role="dialog"`, KHÔNG backdrop — xem quyết định 1 ở đầu
         file. Đây là một thẻ trong dòng chảy của trang; timeline dưới nó vẫn sống.
         BA HÀNG (cùng giải phẫu với «Xoá watermark»): Đầu · Trạng thái · Tiến độ.
         `shadow-resting` chứ không raised — nó là một thẻ nằm trong cột, không phải thứ nổi lên. */
      data-testid="highlight-bar"
      className="mt-2 flex shrink-0 flex-col gap-3 rounded-card bg-canvas p-3 shadow-resting"
    >
      {/* ── ĐẦU: ô icon · tên câu thường · ngữ cảnh (nhạc · thời lượng · quét · chi tiết) · «?» ·
          nút chính · X. Cụm giữa tự cuộn ngang ở cửa sổ hẹp thay vì ăn thêm chiều cao. */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-control-sm w-control-sm shrink-0 items-center justify-center rounded-control bg-brand text-on-brand">
          <Sparkles className="size-4" />
        </span>
        <span className="shrink-0 text-title text-ink">{t('Build highlight')}</span>

        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <Button
            size="sm"
            variant="secondary"
            icon={<Music />}
            onClick={chonNhac}
            disabled={dangChon || dangDo}
            title={t('Pick the track the cuts will follow')}
          >
            <span className="max-w-[12rem] truncate">
              {nhac ? nhac.ten : t('Choose music')}
            </span>
          </Button>
          {nhac ? (
            <IconButton
              size="sm"
              onClick={xoaNhac}
              variant="secondary"
              title={t('Remove this music track')}
              aria-label={t('Remove this music track')}
            >
              <Trash2 />
            </IconButton>
          ) : null}

          <SegmentedControl
            size="sm"
            value={doDaiDich}
            onChange={(value) => {
              const next = value as DoDaiDichHL;
              setDoDaiDich(next);
              if (next !== 'tuyChinh') {
                setDoDaiTuyChinhDraft(hienThiGiay(doDaiTuyChinh));
                setDangSuaDoDai(false);
                setLoiDoDai(null);
              }
              if (next === 'nhac' && nhac) setChiTietMo(true);
            }}
            options={[
              { value: '15', label: '15s' },
              { value: '30', label: '30s' },
              { value: '60', label: '60s' },
              { value: '90', label: '90s' },
              {
                value: 'nhac',
                label: nhac ? t('Range') : t('All'),
                title: nhac ? t('Selected range') : t('All footage'),
              },
              { value: 'tuyChinh', label: t('Custom') },
            ]}
          />

          {doDaiDich === 'tuyChinh' ? (
            <label className="flex shrink-0 items-center gap-1 text-caption text-ink-soft">
              <input
                type="text"
                inputMode="decimal"
                aria-label={t('Seconds')}
                value={doDaiTuyChinhDraft}
                onChange={(e) => {
                  setDoDaiTuyChinhDraft(e.target.value);
                  setDangSuaDoDai(true);
                  setLoiDoDai(null);
                }}
                onBlur={commitDoDaiTuyChinh}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') {
                    setDoDaiTuyChinhDraft(hienThiGiay(doDaiTuyChinh));
                    setDangSuaDoDai(false);
                    setLoiDoDai(null);
                  }
                }}
                className="h-control-sm w-14 rounded-control bg-sunken px-1.5 text-mono-sm text-ink outline-none"
              />
              <span>s</span>
            </label>
          ) : null}

          {/* Đang quét thì nút này nhường chỗ: hàng Tiến độ bên dưới đã mang «Huỷ». */}
          {isDesktop && !dangQuet ? (
            <Button
              size="sm"
              variant="secondary"
              icon={<Activity />}
              onClick={batDauQuet}
              disabled={kho.length === 0}
              title={t('Score the footage by motion and brightness before picking scenes')}
            >
              {soCuaQuet !== null ? t('Rescan') : t('Scan')}
            </Button>
          ) : null}

          <Button
            size="sm"
            variant={chiTietMo ? 'secondary' : 'ghost'}
            icon={<SlidersHorizontal />}
            trailing={
              <ChevronDown className={chiTietMo ? 'rotate-180 transition-transform' : 'transition-transform'} />
            }
            onClick={() => setChiTietMo((open) => !open)}
            aria-expanded={chiTietMo}
            title={t('Music range and build details')}
          >
            {t('Details')}
          </Button>
        </div>

        <InfoDot label={t('About Build Highlight')} align="end">
          <div className="flex flex-col gap-1.5 text-caption">
            <span>
              {nhac
                ? t('Scenes are cut on the music’s beat and joined into ONE file; the music runs unbroken underneath it, fading once at each end.')
                : t('Music is optional. Without it, the app scans the footage first, ranks the stronger visual moments, and joins them into ONE file.')}
            </span>
            <span>{t('The draft is real clips — trim, reorder or delete them on the timeline afterwards. One undo takes the whole build back.')}</span>
            <span>{t('Building replaces the {count} clips on the timeline.', { count: soClip })}</span>
            {tin ? <span>{tin}</span> : null}
          </div>
        </InfoDot>
        <Button
          size="sm"
          variant="primary"
          icon={<Sparkles />}
          disabled={!dungDuoc}
          onClick={dungTuDong}
          title={
            dungDuoc
              ? tin ?? undefined
              : kho.length === 0
                ? t('There is no usable footage on the timeline yet. Load a video first.')
                : nhac
                  ? t('The selected music range needs at least four beat markers.')
                  : t('The footage is not ready to build yet.')
          }
          trailing={
            xemTruoc && !chuaDuNhac ? (
              <span className="text-mono-sm text-white/80">{`${xemTruoc.soCanh} · ${xemTruoc.tong.toFixed(1)}s`}</span>
            ) : undefined
          }
        >
          {daDung ? t('Build reel again') : t('Build reel')}
        </Button>
        <IconButton
          size="sm"
          onClick={dong}
          variant="secondary"
          title={t('Close')}
          aria-label={t('Close the highlight tool')}
        >
          <X />
        </IconButton>
      </div>

      {/* Range, BPM và số đo nằm sau Details. Chúng vẫn ở ngay tại chỗ để sửa nhanh, nhưng không
          chiếm ba hàng trong mọi lượt dựng. */}
      {chiTietMo ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-control bg-sunken px-2.5 py-1.5 text-caption text-ink-soft">
          {nhac && thoiLuongNhac > 0 ? (
            <>
              <span className="text-label-lc text-ink">{t('Music range')}</span>
              <label className="flex items-center gap-1">
                {t('In')}
                <input
                  type="text"
                  inputMode="decimal"
                  value={nhacInDraft}
                  onChange={(e) => {
                    setNhacInDraft(e.target.value);
                    setDangSuaKhoangNhac(true);
                    setLoiKhoangNhac(null);
                  }}
                  onBlur={commitKhoangNhac}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      setNhacInDraft(hienThiGiay(nhacInSec));
                      setDangSuaKhoangNhac(false);
                      setLoiKhoangNhac(null);
                    }
                  }}
                  className="h-control-sm w-14 rounded-control bg-canvas px-1.5 text-mono-sm text-ink outline-none"
                />
              </label>
              <span aria-hidden="true">→</span>
              <label className="flex items-center gap-1">
                {t('Out')}
                <input
                  type="text"
                  inputMode="decimal"
                  value={nhacOutDraft}
                  onChange={(e) => {
                    setNhacOutDraft(e.target.value);
                    setDangSuaKhoangNhac(true);
                    setLoiKhoangNhac(null);
                  }}
                  onBlur={commitKhoangNhac}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                      setNhacOutDraft(hienThiGiay(nhacOutSec));
                      setDangSuaKhoangNhac(false);
                      setLoiKhoangNhac(null);
                    }
                  }}
                  className="h-control-sm w-14 rounded-control bg-canvas px-1.5 text-mono-sm text-ink outline-none"
                />
              </label>
              <Chip size="micro" tone="blue">{`${hienThiGiay(nhacOutSec - nhacInSec)}s`}</Chip>
            </>
          ) : (
            <span>{t('Footage to draw from: {seconds}s across {count} clips.', {
              seconds: Math.round(tuLieuKhaDung(kho)),
              count: new Set(kho.map((uv) => uv.goc)).size,
            })}</span>
          )}
          {dangDo ? <Chip size="micro" tone="neutral">{t('Detecting beats…')}</Chip> : null}
          {phanTich && !dangDo ? (
            <Chip size="micro" tone={phanTich.tinCay >= TIN_CAY_NHIP_DEU ? 'blue' : 'amber'}>
              {`${phanTich.bpm.toFixed(1)} BPM · ${Math.round(phanTich.tinCay * 100)}%`}
            </Chip>
          ) : null}
          {ts.bpmTay > 0 ? (
            <Chip size="micro" tone="neutral">{t('BPM by hand: {bpm}', { bpm: ts.bpmTay })}</Chip>
          ) : null}
          {soCuaQuet !== null ? (
            <Chip size="micro" tone="neutral">{t('{count} windows scored', { count: soCuaQuet })}</Chip>
          ) : null}
          {/* HM-AI-14: cắt cảnh cùng lượt quét — ứng viên đã được thu về ranh cảnh thật. */}
          {soCuaQuet !== null && soCatQuet > 0 ? (
            <Chip size="micro" tone="neutral">{t('{count} scene cut(s)', { count: soCatQuet })}</Chip>
          ) : null}
        </div>
      ) : null}

      {/* ── TRẠNG THÁI — một dải nói CẢ thành công lẫn lỗi, không giấu trong «?» hay `title`,
          không cắt một dòng. Lỗi thắng tin: có lỗi thì tin cũ không còn đúng. */}
      {loiHienTai ? (
        <Callout tone="warn" size="sm">
          {loiHienTai}
        </Callout>
      ) : tin ? (
        <Callout tone="info" size="sm">
          {tin}
        </Callout>
      ) : null}

      {/* ── TIẾN ĐỘ — thanh + caption + «Huỷ» ghost ──────────────────────────────────────── */}
      {dangQuet && (
        <div className="flex items-center gap-2">
          {/* `min-w-12 flex-1` (soát lại 13/09): thanh chỉ lấy chỗ CÒN LẠI. Không có nó thanh mang `w-full`
              (bề ngang gốc 100 %) nên chia phần thiếu với dòng chữ theo tỉ lệ ⇒ chữ LUÔN bị cắt, kể cả
              tên ngắn trên thanh 1 150 px (145/181 px) và « · 45%» ở cuối không bao giờ thấy. Đo lại:
              tên ngắn hiện đủ ở 360/700/1 150 px; tên 63 ký tự trên 360 px thì chữ cắt, thanh giữ 48 px. */}
          <ProgressBar
            className="min-w-12 flex-1"
            value={tienDoQuet ?? 0}
            indeterminate={tienDoQuet === null}
            aria-label={t('Motion scan')}
          />
          {/* `min-w-0 truncate` KHÔNG kèm `shrink-0` (soát chéo 13/09, cùng khuôn lỗi Boss chụp ở nhóm
              Formats bên Download): `shrink-0` cấm co nên `truncate` không bao giờ cắt — tên file nguồn
              63 ký tự trên thanh 360 px đẩy thanh tiến độ về 0 px và nút Huỷ ra ngoài hàng 216 px
              (đo bằng Chromium với CSS thật). */}
          <span className="min-w-0 truncate text-caption text-ink-soft" title={tenDangQuet}>
            {t('Scanning {name}…', { name: tenDangQuet })}
            {tienDoQuet !== null ? ` · ${tienDoQuet}%` : ''}
          </span>
          <Button size="sm" variant="ghost" onClick={huyQuet}>
            {t('Cancel')}
          </Button>
        </div>
      )}
    </div>
  );
}
