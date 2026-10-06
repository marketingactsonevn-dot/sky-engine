/**
 * BẢNG PHỤ ĐỀ — nghe ra chữ, rồi SỬA TAY (mũi F11, 31/08; chuẩn hoá 04/09).
 *
 * ═══ VÌ SAO PANEL NÀY TRÔNG NHƯ THẾ NÀY — ba điều ĐO ĐƯỢC, không phải ba sở thích ═══
 *
 * 1. **«Thay tất cả» đứng TRÊN bảng dòng thoại.** Việc ĐẦU TIÊN sau khi nghe xong là sửa tên riêng
 *    cả băng một lượt — không model nào đoán đúng MỌI tên riêng của một đám cưới.
 * 2. **Tìm KHÔNG phân biệt hoa/thường.** Đại ca gõ «Nguyễn» theo phản xạ; băng ra «nguyễn» mà ô
 *    im lặng trả «0 chỗ» thì trông y hệt app hỏng.
 * 3. **Số lần thay hiện thành CHỮ.** «Đã thay 37 chỗ» và «không khớp chỗ nào» phải khác nhau trên
 *    màn hình.
 *
 * ═══ 04/09 (SÁNG) — HEADER HAI HÀNG, VÀ THẺ NÀY LÀ PHẦN TIẾP CỦA PANEL CLIP ═══
 *   Đại ca chụp cột 420 px: «Sub…» «Nothi…» + chip SẴN SÀNG + nút «Nghe ra chữ» + chấm «?» đè
 *   nhau. Nguyên nhân: header `Card` là MỘT HÀNG flex, actions `shrink-0`, tiêu đề bị `truncate`.
 *   Nay thẻ không dùng header của Card: nhóm «Phụ đề» (khối chìm cùng hình với bốn nhóm của
 *   `BangThuocTinhClip`) mở bằng tiêu đề nhóm + chip + «?» trên MỘT hàng, dòng trạng thái, rồi
 *   nút chính TRỌN hàng — không còn gì để cắt ở 360 px. Nhóm «Nghe» cũ gộp vào đây (ô ngôn ngữ
 *   ngay dưới nút nghe); «Dòng» là nhóm thứ hai; «Kiểu chữ» là khối gập tone sunken.
 *
 * ═══ 04/09 — HAI ĐIỀU ĐỔI ═══
 *   · MODEL THIẾU ⇒ KHÔNG TẢI NGẦM NỮA. Panel nghiệp vụ chỉ nói «chưa cài model X
 *     (574 MB)» kèm nút «Mở Trung tâm cấu hình» — nơi DUY NHẤT có nút tải/xoá/dời. Nút «Nghe ra
 *     chữ» khoá cho tới khi model có mặt, và cái giá ấy đọc được ngay trên header.
 *   · DANH SÁCH DÒNG ẢO HOÁ (~30 hàng vẽ thật) và GHI STORE KHI RỜI Ô / 150 ms: băng lễ 40 phút là
 *     300–600 dòng; vẽ hết và ghi con dấu clip mỗi phím là timeline vẽ lại theo từng ký tự gõ.
 *
 * ⚠️ PHỤ ĐỀ LÀ THUỘC TÍNH CỦA CLIP (`VideoSegment.subtitles`), KHÔNG phải add-in nổi trên timeline
 * — lý do ở khối chú thích của trường ấy trong `types.ts`. Panel này đọc `selectedSegmentId`.
 *
 * MỘT export component duy nhất (luật Fast Refresh); selector trả primitive hoặc tham chiếu sẵn
 * có trong store (luật `check-selectors`).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Captions, ClipboardPaste, Ear, FileUp, X } from 'lucide-react';
import {
  Button,
  Callout,
  Card,
  Chip,
  Disclosure,
  Field,
  Input,
  ProgressBar,
  SectionLabel,
  SegmentedControl,
  Select,
  SettingRow,
  Slider,
} from './ui';
import { ColorPickerPopover } from '../../components/ColorPickerPopover';
import { useStore } from '../store/useStore';
import { dauCueCuaClip, thuocTuCue, tocDoCueCua } from '../core/phuDeLane';
import {
  CPS_MAC_DINH,
  CPS_MAX,
  CPS_MIN,
  datKichBan,
  diemBatDauKichBan,
  dongTuKichBan,
  nhapFilePhuDe,
} from '../core/kichBanPhuDe';
import { useT } from '../../lib/i18n';
import { formatBytes } from '../../lib/formatBytes';
import { FONT_PHU_DE_VIET } from '../../lib/fontCatalog';
import { openHostControlCenter } from '../host';
import {
  KY_TU_MOT_DONG_PHU_DE,
  MAC_DINH_KIEU_PHU_DE,
  MODEL_NGHE,
  NGON_NGU_MAC_DINH,
  THONG_BAO_NGOAI_VUNG_LOI,
  docSrt,
  kieuHieuDung,
  thayTatCa,
  vietSrt,
} from '../services/phuDeService';
import type {
  BangPhuDe,
  CuePhuDe,
  KieuPhuDe,
  NgonNguNghe,
  TrangThaiBoNghe,
} from '../services/phuDeService';
/* GỌI THẲNG HÀM TỰ DO của engine native, KHÔNG thêm phương thức vào interface `Engine`: bản web
   không có whisper và sẽ không bao giờ có — cùng nếp `cancelNativeTask`/`nativeSaveTextFile`. */
import { cancelNativeTask, nativeSaveTextFile, ngheRaChuChiTiet, trangThaiBoNghe } from '../engine/native';
import { theoDoiNghe } from '../services/chipNenPhuDe';
import { datAn } from '../../lib/tienTrinhNen';

/**
 * MẶC ĐỊNH CHUNG — một nguồn sự thật (`MAC_DINH_KIEU_PHU_DE`, cạnh `sinhAss`). Panel không chép
 * tay con số nào; kiểu HIỆU DỤNG (mặc định app → mặc định dự án → clip) ra từ `kieuHieuDung`, đúng
 * hàm mà `sinhAss`, preview và `digestPhuDe` cùng đọc.
 */
const KIEU_MAC_DINH = MAC_DINH_KIEU_PHU_DE;

/** Chiều cao một hàng trong danh sách dòng (px, lưới 4) — cố định để ảo hoá tính được vị trí. */
const CAO_HANG = 32;
/** Vẽ thật bao nhiêu hàng quanh vùng nhìn thấy. */
const SO_HANG_VE = 30;
/** Rời ô là ghi ngay; đang gõ thì ghi sau chừng này ms. */
const CHO_GHI_MS = 150;

/** Mốc `12.34` → `0:12` — bấm vào là đầu đọc nhảy tới, nên nó phải đọc được trong một liếc. */
function mocNgan(giay: number): string {
  const m = Math.floor(giay / 60);
  const s = Math.floor(giay % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Tiền tố của lựa chọn «họ chữ chung» trong ô chọn font — phân biệt với `fontId` của catalog. */
const HO_CHU = 'family:';

/**
 * MỘT NHÓM TRONG PANEL — CÙNG CHUỖI với `BangThuocTinhClip.tsx` (đọc chú thích ở đó). Hai thẻ
 * này đứng chồng nhau trong cùng ngữ cảnh `clip`, nên mắt phải thấy MỘT cột nhóm cùng hình.
 */
const LOP_NHOM = 'flex flex-col gap-2 rounded-card bg-sunken p-3';
/** Tiêu đề nhóm: 13/500 mực đậm — đè `label-lc`/`ink-soft` mặc định của `SectionLabel`. */
const LOP_TIEU_DE_NHOM = 'text-body-md text-ink';
/** Hàng công tắc trên nền chìm: hover phải NỔI (surface) — hover-sunken trên sunken là vô hình. */
const LOP_HANG_TREN_NEN_CHIM = 'hover:bg-surface';

export function PhuDeInspector(): React.ReactElement | null {
  const t = useT();
  const segmentId = useStore((s) => s.selectedSegmentId);
  const segment = useStore((s) => s.segments.find((x) => x.id === s.selectedSegmentId) ?? null);
  const updateSegment = useStore((s) => s.updateSegment);
  const sources = useStore((s) => s.sources);
  /* Mặc định dự án (`settings.phuDeKieu`) — đọc mềm: trường này do mũi phụ đề cắm
     vào thiết lập cắt; chưa có thì kiểu hiệu dụng rơi về mặc định app, không hỏng gì. */
  const kieuDuAn = useStore(
    (s) => (s.cutSettings as { phuDeKieu?: KieuPhuDe | null }).phuDeKieu ?? null,
  );

  const [trangThai, setTrangThai] = useState<TrangThaiBoNghe | null>(null);
  const [dangChay, setDangChay] = useState(false);
  const [phanTram, setPhanTram] = useState(0);
  /* CHIP VIỆC NỀN (HM-AI-02): trong lúc CHÍNH thẻ này đang nghe, nó đã in phần trăm ngay dưới
     nút — chip header là thừa. Thẻ unmount giữa lượt (đổi ngữ cảnh cột phải, đổi workspace) là
     cleanup trả chip về: lúc ấy chip là thứ duy nhất nói whisper còn đang nghe. */
  useEffect(() => {
    if (!dangChay) return;
    datAn(true, 'phude');
    return () => datAn(false, 'phude');
  }, [dangChay]);
  const [loi, setLoi] = useState<string | null>(null);
  const [tim, setTim] = useState('');
  const [thay, setThay] = useState('');
  const [tinNhan, setTinNhan] = useState<string | null>(null);
  const [taskId] = useState(() => `phude-${Math.random().toString(36).slice(2)}`);
  /* Danh sách ảo hoá: chỉ cần biết đã cuộn tới đâu. */
  const [cuon, setCuon] = useState(0);
  /* Bản nháp của MỘT dòng đang gõ (`i` là chỉ số cue). Ghi store khi rời ô hoặc sau 150 ms. */
  const [nhapDong, setNhapDong] = useState<{ i: number; chu: string } | null>(null);
  const henGhi = useRef<number | null>(null);
  /* HM-FC-20 — DÁN LỜI: khung soạn mở/đóng, lời đang dán, nhịp đọc. State của panel (không vào dự án):
     thứ vào dự án là các cue sinh ra, và chúng đi đúng cửa `ghiBang` như cue nghe được. */
  const [danLoi, setDanLoi] = useState(false);
  const [loiDan, setLoiDan] = useState('');
  const [cps, setCps] = useState(CPS_MAC_DINH);
  const oFile = useRef<HTMLInputElement | null>(null);
  /* Đầu phát CHỈ khi khung dán đang mở (dòng xem trước «từ 0:12»), làm tròn 0,1 s — đóng khung là
     selector trả hằng 0, panel không vẽ lại theo từng khung phát. Lúc bấm «Tạo» đọc số CHÍNH XÁC. */
  const giayDauPhat = useStore((s) => (danLoi ? Math.floor(s.currentTime * 10) / 10 : 0));

  /* NGÔN NGỮ NGHE — state của panel, KHÔNG đọc thẳng `bang.ngonNgu`: ô này phải bấm được TRƯỚC
     khi có băng nào. Sau khi nghe xong, giá trị ghi vào `bang.ngonNgu` để file dự án nhớ. */
  const [ngonNgu, setNgonNgu] = useState<NgonNguNghe>(NGON_NGU_MAC_DINH);
  /* HM-FC-18 — công tắc «Mốc từng từ» của LƯỢT NGHE (state panel, không vào dự án). `null` = theo kiểu chữ:
     kiểu hiệu dụng đang là karaoke/hiện dần thì bật sẵn — người đã chọn chữ chạy theo lời thì cần mốc từ. */
  const [ghiMocTuChon, setGhiMocTuChon] = useState<boolean | null>(null);
  useEffect(() => {
    const daGhi = segment?.subtitles?.ngonNgu;
    setNgonNgu(daGhi === 'vi' || daGhi === 'en' || daGhi === 'auto' ? daGhi : NGON_NGU_MAC_DINH);
  }, [segmentId, segment?.subtitles?.ngonNgu]);

  /* Đổi clip là vứt bản nháp dòng: nó thuộc về clip cũ. */
  useEffect(() => {
    setNhapDong(null);
    setCuon(0);
    setGhiMocTuChon(null);
  }, [segmentId]);

  // Hỏi trạng thái bộ nghe MỘT LẦN lúc mount và sau mỗi lượt chạy: nó đọc thư mục, không đáng
  // chạy lại mỗi khung hình.
  useEffect(() => {
    let song = true;
    void trangThaiBoNghe()
      .then((tt: TrangThaiBoNghe) => {
        if (song) setTrangThai(tt);
      })
      .catch(() => undefined);
    return () => {
      song = false;
    };
  }, [dangChay]);

  // Tiến độ đi qua sự kiện `phude-progress` của Rust theo `taskId`, nên một nút Huỷ giết được
  // đúng cái đang chạy.
  useEffect(() => {
    let huy: (() => void) | undefined;
    void import(/* @vite-ignore */ '@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<{ task_id: string; phan_tram: number }>('phude-progress', (ev) => {
          if (ev.payload.task_id === taskId) setPhanTram(ev.payload.phan_tram);
        }),
      )
      .then((un) => {
        huy = un;
      })
      .catch(() => undefined);
    return () => huy?.();
  }, [taskId]);

  const bang: BangPhuDe | null = segment?.subtitles ?? null;
  /* Bản mới nhất của băng cho những handler gọi SAU một khoảng chờ (ghi 150 ms). */
  const bangRef = useRef(bang);
  bangRef.current = bang;

  /* ĐÚNG TÊN FILE, không phải «có file .bin nào đó»: «thư mục có ít nhất một `.bin`» hỏng ngay
     ngày đổi model — máy có model cũ thì app bỏ qua lượt tải rồi nạp một đường không tồn tại. */
  const coModel = (trangThai?.model_co ?? []).some(([ten]) => ten === MODEL_NGHE.ten);

  const ghiBang = useCallback(
    (moi: BangPhuDe | null) => {
      if (segmentId) updateSegment(segmentId, { subtitles: moi });
    },
    [segmentId, updateSegment],
  );

  /* Kiểu chữ nằm TRONG băng phụ đề (nửa sau của ô 13 con dấu — `digestPhuDe` băm nội dung dòng
     VÀ kiểu chữ). Tách ra là đổi cỡ chữ mà con dấu không đổi ⇒ giao khách băng sai cỡ. */
  const ghiKieu = useCallback(
    (vaKieu: Partial<KieuPhuDe>) => {
      if (!bang) return;
      ghiBang({ ...bang, kieu: { ...bang.kieu, ...vaKieu } });
    },
    [bang, ghiBang],
  );

  /** Ghi chữ của dòng `i` vào store (đọc băng MỚI NHẤT qua ref, vì có thể gọi sau 150 ms). */
  const ghiDong = useCallback(
    (i: number, chu: string) => {
      const b = bangRef.current;
      if (!b || !b.cues[i] || b.cues[i].chu === chu) return;
      ghiBang({ ...b, cues: b.cues.map((x, j) => (j === i ? { ...x, chu } : x)) });
    },
    [ghiBang],
  );
  const goDong = (i: number, chu: string) => {
    setNhapDong({ i, chu });
    if (henGhi.current !== null) window.clearTimeout(henGhi.current);
    henGhi.current = window.setTimeout(() => {
      henGhi.current = null;
      ghiDong(i, chu);
    }, CHO_GHI_MS);
  };
  const roiDong = () => {
    if (henGhi.current !== null) {
      window.clearTimeout(henGhi.current);
      henGhi.current = null;
    }
    if (nhapDong) ghiDong(nhapDong.i, nhapDong.chu);
    setNhapDong(null);
  };
  useEffect(
    () => () => {
      if (henGhi.current !== null) window.clearTimeout(henGhi.current);
    },
    [],
  );

  const nghe = useCallback(async (epMocTu?: boolean) => {
    if (!segment || !coModel) return;
    const mocTu = epMocTu ?? ghiMocTuChon ?? kieuHieuDung(KIEU_MAC_DINH, kieuDuAn, bang?.kieu).theoTu !== 'dong';
    const nguon = sources.find((s) => s.id === (segment.sourceId ?? sources[0]?.id)) ?? sources[0];
    if (!nguon?.ref?.path) {
      setLoi(t('The app does not know where that file is on disk.'));
      return;
    }
    setLoi(null);
    setPhanTram(0);
    try {
      setDangChay(true);
      const kq = await theoDoiNghe(taskId, segment.id, () => ngheRaChuChiTiet({
        taskId,
        inputPath: nguon.ref.path,
        startSec: segment.startTime,
        endSec: segment.endTime,
        modelPath: `${trangThai?.kho_model ?? ''}/${MODEL_NGHE.ten}`,
        ngonNgu,
        tenRieng: bang?.tenRieng,
        mocTu,
      }));
      // LỌC RÁC ngay tại cửa vào (docSrt) — cue của `kq` đã qua bộ lọc ảo giác + VAD (04/09).
      // Vòng `.srt` ấy chỉ chở chữ + mốc ⇒ gắn lại mốc từng từ (HM-FC-18) theo mốc đầu cue (ms).
      const tuTheoMoc = new Map(kq.cues.flatMap((c) => (c.tu ? [[Math.round(c.batDau * 1000), c.tu] as const] : [])));
      const cues = docSrt(vietSrt(kq.cues)).map((c) => {
        const tu = tuTheoMoc.get(Math.round(c.batDau * 1000));
        return tu ? { ...c, tu } : c;
      });
      /* W02 — vùng lời của CHÍNH lượt này đi theo băng (giờ nguồn) để gợi ý cắt đọc lại, không đo lại. Lượt
         không có VAD thì bản ghi cũ (nếu có) ở lại: nó vẫn đúng về tiếng của đoạn nguồn nó đã nghe. */
      ghiBang({ ...(bang ?? {}), cues, ngonNgu, ...(kq.vungLoi ? { vungLoi: kq.vungLoi } : {}) });
      /* Nói thật cả hai con số: nghe được bao nhiêu, và đã BỎ bao nhiêu dòng nghi là ảo giác /
         «không thấy lời nói» — người dùng phải biết vì sao băng nhạc không ra chữ. */
      const daNghe = t('Heard {n} lines.', { n: cues.length });
      const cau = [daNghe];
      if (kq.soCueNgoaiLoi) cau.push(t(THONG_BAO_NGOAI_VUNG_LOI, { n: kq.soCueNgoaiLoi }));
      if (kq.thongBao) cau.push(t(kq.thongBao, { n: kq.soCueBoAoGiac }));
      if (mocTu) cau.push(t('{n} of {m} lines have word timing.', { n: cues.filter((c) => c.tu).length, m: cues.length }));
      setTinNhan(cau.join(' '));
    } catch (e) {
      /* Rust từ chối bằng CHUỖI («Cancelled»), còn chốt huỷ phía JS (R08) ném `Error` — cùng một dòng chữ cho cả hai. */
      setLoi((e as Error)?.message ?? String(e));
    } finally {
      setDangChay(false);
    }
  }, [segment, sources, coModel, taskId, trangThai, bang, ghiBang, t, ngonNgu, ghiMocTuChon, kieuDuAn]);

  const huy = useCallback(async () => {
    await cancelNativeTask(taskId).catch(() => undefined);
  }, [taskId]);

  /* ── HM-FC-20 · NHẬP `.srt`/`.ass` — THAY cả băng của clip (y như «Nghe lại» ghi đè), giữ kiểu chữ
     và sổ tên riêng; MỘT bước ⌘Z có tên. `<input type=file>` là đủ: cần NỘI DUNG, không cần đường dẫn
     (webview trả Blob — chính cái giới hạn khiến overlay phải đi `pickMedia` — ở đây vô hại). */
  const nhapFile = useCallback(
    async (file: File) => {
      if (!segment) return;
      setLoi(null);
      const kq = nhapFilePhuDe(file.name, new Uint8Array(await file.arrayBuffer()), segment);
      if (!kq) {
        setLoi(t('Only .srt, .ass and .ssa files can be imported.'));
        return;
      }
      if (kq.cues.length === 0) {
        setLoi(
          kq.soNgoaiClip > 0
            ? t('Every line in {name} falls outside this clip.', { name: file.name })
            : t('No subtitle lines found in {name}.', { name: file.name }),
        );
        return;
      }
      /* Băng MỚI NHẤT (qua ref): giữa lúc chọn file và lúc đọc xong có một nhịp `await`. */
      const bangNay = bangRef.current;
      const soCu = bangNay?.cues.length ?? 0;
      const st = useStore.getState();
      st.beginHistoryTransaction('Import subtitles');
      try {
        ghiBang({ ...(bangNay ?? {}), cues: kq.cues });
      } finally {
        st.endHistoryTransaction();
      }
      const cau = [t('Imported {n} lines from {name}.', { n: kq.cues.length, name: file.name })];
      if (soCu > 0) cau.push(t('Replaced the {n} earlier lines.', { n: soCu }));
      if (kq.theoGioNguon) cau.push(t('Its times follow the source video, so they were moved to this clip.'));
      if (kq.soNgoaiClip > 0) cau.push(t('{n} lines fall outside this clip and were left out.', { n: kq.soNgoaiClip }));
      if (kq.bangMa === 'windows-1258') cau.push(t('Read as Windows-1258, not UTF-8.'));
      setTinNhan(cau.join(' '));
    },
    [segment, ghiBang, t],
  );

  /* ── HM-FC-20 · DÁN LỜI ⇒ dòng nối nhau từ đầu phát. Đọc đầu phát CHÍNH XÁC lúc bấm (không phải số
     làm tròn của dòng xem trước); cue cũ chồng quãng mới bị thay — đúng con số dòng xem trước đã nói. */
  const taoTuLoi = useCallback(() => {
    if (!segment) return;
    const d = diemBatDauKichBan(segment, useStore.getState().currentTime);
    const kq = datKichBan(bang?.cues ?? [], dongTuKichBan(loiDan, cps), d.batDau, d.daiClip);
    if (!kq.cues) return;
    const cuesMoi: CuePhuDe[] = kq.cues;
    const st = useStore.getState();
    st.beginHistoryTransaction('Paste script as subtitles');
    try {
      ghiBang({ ...(bang ?? {}), cues: cuesMoi });
    } finally {
      st.endHistoryTransaction();
    }
    const cau = [t('Added {n} lines.', { n: kq.soDongMoi })];
    if (kq.soDongThay > 0) cau.push(t('Replaced {n} earlier lines in that stretch.', { n: kq.soDongThay }));
    setTinNhan(cau.join(' '));
    setLoi(null);
    setDanLoi(false);
    setLoiDan('');
  }, [segment, bang, loiDan, cps, ghiBang, t]);

  if (!segment || segment.isSource) return null;

  const cues = bang?.cues ?? [];
  const hd = kieuHieuDung(KIEU_MAC_DINH, kieuDuAn, bang?.kieu);
  const tenNgonNgu =
    ngonNgu === 'vi' ? t('Vietnamese') : ngonNgu === 'en' ? t('English') : t('Auto-detect');
  const nhanViTri = hd.viTri === 'tren' ? t('Top') : hd.viTri === 'giua' ? t('Middle') : t('Bottom');
  const giaTriFont = hd.fontId ?? `${HO_CHU}${hd.fontFamily}`;
  /* HM-FC-18 — công tắc hiệu dụng + số dòng đã có mốc từng từ (nói thật: dòng thiếu thì chữ chạy đều). */
  const ghiMocTu = ghiMocTuChon ?? hd.theoTu !== 'dong';
  const soCoMocTu = cues.filter((c) => c.tu?.length).length;
  const nhanTheoTu =
    hd.theoTu === 'karaoke' ? t('Highlight as spoken') : hd.theoTu === 'hienDan' ? t('Reveal word by word') : null;

  /* Dòng xem trước của khung dán — CÙNG hai hàm mà nút «Tạo» gọi, nên câu «thay 3 dòng cũ» / «co nhịp»
     nói đúng điều sẽ xảy ra. Lời vài nghìn ký tự: < 1 ms mỗi lần gõ (đo ở `check:cut:kichban`). */
  const xemDan = danLoi
    ? (() => {
        const dong = dongTuKichBan(loiDan, cps);
        const d = diemBatDauKichBan(segment, giayDauPhat);
        return { d, soDong: dong.length, kq: datKichBan(cues, dong, d.batDau, d.daiClip) };
      })()
    : null;

  /* Cửa sổ ảo hoá: hàng đầu vẽ thật, hàng cuối (không vượt mảng), hai đệm trên/dưới. */
  const hangDau = Math.max(0, Math.floor(cuon / CAO_HANG) - 2);
  const hangCuoi = Math.min(cues.length, hangDau + SO_HANG_VE);

  /* DÒNG TRẠNG THÁI của băng — một câu ngắn dưới tiêu đề nhóm: kết quả lượt vừa rồi («Nghe ra 12
     dòng.» / «Đã thay 3 chỗ.»), không thì «12 dòng · Tiếng Việt», chưa có gì thì «Chưa nghe ra chữ». */
  const trangThaiBang =
    tinNhan ?? (cues.length > 0 ? `${t('{n} lines', { n: cues.length })} · ${tenNgonNgu}` : t('Nothing transcribed yet'));

  return (
    <Card
      padding="sm"
      /* KHÔNG có `title`/`actions` của Card (04/09 sáng). Header cũ là MỘT HÀNG `flex` với nút
         «Nghe ra chữ» trong `shrink-0`: ở cột 360–420 px, chip + nút + chấm «?» ăn ~240 px và tiêu
         đề bị cắt còn «Sub…», «Nothi…» — ảnh Đại ca chụp. Nay header là hai hàng trong chính nhóm
         đầu: tiêu đề + chip trạng thái + «?» một hàng, nút chính TRỌN hàng dưới. Danh tính của
         thẻ (tên clip) đã ở header thẻ Clip ngay trên; thẻ này là phần tiếp của cùng một panel.
         `pt-0`: lề trên của thẻ này + `pb-3` của thẻ Clip = 12 px, đúng nhịp giữa các nhóm. */
      className="bg-transparent pt-0 shadow-none"
      data-testid="phu-de-inspector"
    >
      <div className="flex flex-col gap-3">
        {/* ── NHÓM PHỤ ĐỀ · NGHE ───────────────────────────────────────────────────────────
            whisper-cli mặc định `en`, và «Tự đoán» trên clip ngắn/ồn là cách nhanh nhất để nó
            PHIÊN ÂM BỪA. Mặc định TIẾNG VIỆT, «Tự đoán» đứng cuối. */}
        <section className={LOP_NHOM} data-phu-de-nhom="nghe">
          {/* HÀNG 1: tiêu đề nhóm · chấm «?» dính vào tiêu đề · chip model đẩy phải. */}
          <SectionLabel
            className={LOP_TIEU_DE_NHOM}
            icon={<Captions />}
            info={t('The words are transcribed as spoken. Nothing is translated.')}
            infoLabel={t('About subtitles')}
            actions={
              trangThai ? (
                <Chip size="micro" tone={coModel ? 'green' : 'neutral'}>
                  {coModel ? t('Ready') : t('Missing')}
                </Chip>
              ) : undefined
            }
          >
            {t('Subtitles')}
          </SectionLabel>
          <p className="text-caption text-ink-soft" data-phu-de-trang-thai>
            {trangThaiBang}
          </p>
          {/* HÀNG 2: nút chính TRỌN DÒNG — không bao giờ tranh chỗ với tiêu đề hay chấm «?». */}
          <Button
            type="button"
            onClick={() => void nghe()}
            size="sm"
            variant="primary"
            icon={<Ear />}
            className="w-full"
            disabled={dangChay || !coModel}
            title={!coModel ? t('Install the listener in the Config Hub first.') : undefined}
            data-testid="nghe-ra-chu"
          >
            {cues.length > 0 ? t('Listen again') : t('Transcribe speech')}
          </Button>
          <Field label={t('Language')}>
            <SegmentedControl<NgonNguNghe>
              size="sm"
              fullWidth
              value={ngonNgu}
              onChange={setNgonNgu}
              data-phu-de-ngon-ngu
              /* Khoá từng ô lúc đang chạy: đổi ngôn ngữ giữa lượt nghe chỉ tạo một ô nói dối. */
              options={[
                { value: 'vi', label: t('Vietnamese'), disabled: dangChay },
                { value: 'en', label: t('English'), disabled: dangChay },
                { value: 'auto', label: t('Auto-detect'), disabled: dangChay },
              ]}
            />
          </Field>
          {/* HM-FC-18 — ghi mốc từng từ cho phụ đề nổi theo từ: TUỲ CHỌN của lượt nghe (tắt = argv như cũ). */}
          <div data-phu-de-moc-tu>
            <SettingRow
              label={t('Word timing')}
              info={t('Records when each word is spoken, for subtitles that follow the speech word by word. Listening takes up to about a fifth longer.')}
              on={ghiMocTu}
              onToggle={() => setGhiMocTuChon(!ghiMocTu)}
              disabled={dangChay}
              className={LOP_HANG_TREN_NEN_CHIM}
            />
          </div>
          {/* HM-FC-20 — HAI CỬA VÀO KHÔNG CẦN MODEL: lời đã có chữ (lời thề, lời bài hát) thì khỏi chờ
              máy nghe sai tên riêng. Đứng ngay dưới nút nghe, cùng nhóm: ba cách ra cùng một băng dòng. */}
          <div className="grid grid-cols-2 gap-2" data-phu-de-nhap>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={<FileUp />}
              disabled={dangChay}
              title={t('Times in the file count from the start of this clip, like Save .srt. A file timed to the whole source video is moved to this clip.')}
              onClick={() => oFile.current?.click()}
              data-testid="phu-de-nhap-file"
            >
              {t('Import .srt / .ass')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={<ClipboardPaste />}
              disabled={dangChay}
              aria-pressed={danLoi}
              onClick={() => setDanLoi((v) => !v)}
              data-testid="phu-de-dan-loi"
            >
              {t('Paste words')}
            </Button>
          </div>
          <input
            ref={oFile}
            type="file"
            accept=".srt,.ass,.ssa"
            className="hidden"
            data-phu-de-o-file
            onChange={(e) => {
              const f = e.target.files?.[0];
              /* Xoá giá trị NGAY: chọn lại đúng file ấy (sau khi sửa nó bên ngoài) phải nổ `change` lần nữa. */
              e.target.value = '';
              if (f) void nhapFile(f);
            }}
          />
          {dangChay ? (
            <div className="flex items-center gap-2">
              <ProgressBar size="sm" value={phanTram} aria-label={t('Listening…')} />
              <span className="shrink-0 text-caption text-ink-soft">{`${phanTram.toFixed(0)}%`}</span>
              <Button size="sm" variant="ghost" onClick={() => void huy()}>
                {t('Cancel')}
              </Button>
            </div>
          ) : null}
          {/* MODEL THIẾU — một câu, một nút đưa tới nơi duy nhất có nút tải. */}
          {trangThai && !coModel ? (
            <Callout
              tone="warn"
              size="sm"
              actions={
                <Button size="sm" variant="secondary" onClick={openHostControlCenter}>
                  {t('Open Config Hub')}
                </Button>
              }
            >
              {t('Model {name} ({size}) is not installed yet.', {
                name: MODEL_NGHE.nhan,
                size: formatBytes(MODEL_NGHE.soByte),
              })}
            </Callout>
          ) : null}
          {loi ? (
            <Callout tone="error" size="sm">
              {loi}
            </Callout>
          ) : null}
        </section>

        {/* ── HM-FC-20 · KHUNG DÁN LỜI — nhóm riêng dưới nhóm Phụ đề: ô chữ cần chỗ, và nó mở/đóng. ── */}
        {xemDan ? (
          <section className={LOP_NHOM} data-phu-de-nhom="dan">
            <SectionLabel className={LOP_TIEU_DE_NHOM} icon={<ClipboardPaste />}>
              {t('Paste words')}
            </SectionLabel>
            <textarea
              aria-label={t('Words to turn into subtitle lines')}
              rows={5}
              value={loiDan}
              onChange={(e) => setLoiDan(e.target.value)}
              placeholder={t('Paste the vows or the lyrics here. Each sentence becomes a line.')}
              data-phu-de-loi-dan
              className="w-full min-w-0 resize-y rounded-control border border-hairline bg-surface p-3 text-body text-ink outline-none transition-colors placeholder:text-ink-soft focus-visible:border-brand"
            />
            <Slider
              label={t('Reading pace')}
              value={cps}
              min={CPS_MIN}
              max={CPS_MAX}
              step={1}
              format={(v) => t('{n} chars/s', { n: v })}
              onChange={setCps}
              data-phu-de-cps
            />
            <p className="text-caption text-ink-soft" data-phu-de-xem-dan>
              {xemDan.soDong > 0
                ? t('{n} lines · {dai} long · from {moc}', {
                    n: xemDan.soDong,
                    dai: mocNgan(xemDan.kq.cues ? xemDan.kq.ketThuc - xemDan.kq.batDau : xemDan.kq.tongGiay),
                    moc: mocNgan(xemDan.d.batDau),
                  })
                : t('Each sentence becomes a line of at most {k} characters, shown for its reading time.', {
                    k: KY_TU_MOT_DONG_PHU_DE,
                  })}
            </p>
            {!xemDan.d.tuDauPhat && loiDan.trim() ? (
              <p className="text-caption text-ink-soft">{t('The playhead is outside this clip, so the lines start at its beginning.')}</p>
            ) : null}
            {xemDan.kq.heSo < 1 && xemDan.kq.cues ? (
              <p className="text-caption text-ink-soft" data-phu-de-co-nhip>
                {t('Only {dai} of the clip is left, so the lines are paced faster to fit.', { dai: mocNgan(xemDan.kq.conLai) })}
              </p>
            ) : null}
            {xemDan.kq.soDongThay > 0 ? (
              <p className="text-caption text-ink-soft">
                {t('{n} earlier lines in that stretch will be replaced.', { n: xemDan.kq.soDongThay })}
              </p>
            ) : null}
            {xemDan.kq.lyDo === 'khongVua' ? (
              <Callout tone="warn" size="sm">
                {t('Only {dai} of the clip is left: too short for these words. Move the playhead earlier or paste fewer words.', {
                  dai: mocNgan(xemDan.kq.conLai),
                })}
              </Callout>
            ) : null}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={!xemDan.kq.cues}
                onClick={taoTuLoi}
                data-testid="phu-de-tao-dong"
              >
                {t('Make subtitle lines')}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDanLoi(false)}>
                {t('Cancel')}
              </Button>
            </div>
          </section>
        ) : null}

        {cues.length > 0 && bang ? (
          <>
            {/* ── DÒNG — «Thay tất cả» đứng TRÊN bảng (lý do 1 đầu file) ────────────────── */}
            <section className={LOP_NHOM} data-phu-de-nhom="dong">
              <SectionLabel className={LOP_TIEU_DE_NHOM}>{t('Lines')}</SectionLabel>
              <Field label={t('Replace everywhere')}>
                <div className="flex items-center gap-1.5">
                  <Input
                    size="sm"
                    value={tim}
                    onChange={(e) => setTim(e.target.value)}
                    placeholder={t('heard as')}
                    aria-label={t('heard as')}
                    data-testid="phu-de-tim"
                  />
                  <span className="shrink-0 text-ink-soft" aria-hidden="true">→</span>
                  <Input
                    size="sm"
                    value={thay}
                    onChange={(e) => setThay(e.target.value)}
                    placeholder={t('should be')}
                    aria-label={t('should be')}
                    data-testid="phu-de-thay"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    className="shrink-0"
                    data-testid="phu-de-thay-tat-ca"
                    onClick={() => {
                      const kq = thayTatCa(bang.cues, tim, thay);
                      if (kq.soLanThay > 0) {
                        // GHI CẢ VÀO SỔ TÊN RIÊNG: cùng tên ấy sẽ sai lại ở clip sau, và sổ được
                        // đẩy vào `--prompt` của lượt nghe kế tiếp.
                        const so = [...(bang.tenRieng ?? []), { tim, thay }];
                        ghiBang({ ...bang, cues: kq.cues, tenRieng: so });
                      }
                      setTinNhan(
                        kq.soLanThay > 0 ? t('Replaced {n} places.', { n: kq.soLanThay }) : t('No match.'),
                      );
                    }}
                  >
                    {t('Replace')}
                  </Button>
                </div>
              </Field>
              {bang.tenRieng?.length ? (
                <div className="flex flex-wrap gap-1">
                  {bang.tenRieng.map((n, i) => (
                    <Chip key={`${n.tim}-${i}`} size="micro" tone="neutral" icon={null}>
                      {`${n.tim} → ${n.thay}`}
                      <button
                        type="button"
                        aria-label={t('Remove')}
                        className="inline-flex text-ink-soft hover:text-ink"
                        onClick={() =>
                          ghiBang({ ...bang, tenRieng: bang.tenRieng?.filter((_, j) => j !== i) })
                        }
                      >
                        <X className="size-3" />
                      </button>
                    </Chip>
                  ))}
                </div>
              ) : null}

              {/* Bảng dòng thoại: sửa TẠI CHỖ, mốc bấm được. ẢO HOÁ: hai đệm trên/dưới giữ đúng
                  chiều cao cuộn, chỉ ~30 hàng quanh vùng nhìn thấy là DOM thật. */}
              <div
                className="max-h-64 overflow-y-auto"
                data-testid="phu-de-bang"
                onScroll={(e) => setCuon(e.currentTarget.scrollTop)}
              >
                <div style={{ height: hangDau * CAO_HANG }} aria-hidden="true" />
                {cues.slice(hangDau, hangCuoi).map((c, k) => {
                  const i = hangDau + k;
                  return (
                    <div
                      key={`${i}-${c.batDau}`}
                      data-phu-de-dong={i}
                      className="flex items-center gap-1.5"
                      style={{ height: CAO_HANG }}
                    >
                      <button
                        type="button"
                        className="shrink-0 text-mono-sm text-ink-soft hover:text-ink"
                        title={t('Jump the playhead to this line')}
                        /* QUA `setCurrentTime`, KHÔNG `setState`: action KẸP TRẦN theo đuôi nội dung
                           — một cue sau đuôi clip (trim ngắn SAU lúc nghe) không được đẩy đầu đọc
                           ra ngoài mọi thứ có thể phát.
                           Mốc cue là giờ NGUỒN; `thuocTuCue` chia `rate` — clip 0,5× có cue ở 8 s thì đầu đọc
                           phải tới giây 16 của clip, đúng chỗ file ra hiện câu ấy. */
                        onClick={() => useStore.getState().setCurrentTime(thuocTuCue(dauCueCuaClip(segment), tocDoCueCua(segment), c.batDau))}
                      >
                        {mocNgan(c.batDau)}
                      </button>
                      <Input
                        size="sm"
                        value={nhapDong?.i === i ? nhapDong.chu : c.chu}
                        aria-label={t('{n} lines', { n: i + 1 })}
                        onChange={(e) => goDong(i, e.target.value)}
                        onBlur={roiDong}
                      />
                      {/* XOÁ HẲN khỏi mảng: một cue rỗng vẫn là một cue — vẫn vào `.ass`, vẫn vào
                          ô 13 con dấu. Bộ nghe đẻ ra «ừ», «hửm», và cả dòng nghe ra từ TIẾNG ĐÀN. */}
                      <button
                        type="button"
                        className="shrink-0 text-ink-soft hover:text-danger"
                        title={t('Delete this line')}
                        aria-label={t('Delete this line')}
                        data-testid="phu-de-xoa-dong"
                        onClick={() => {
                          setNhapDong(null);
                          ghiBang({ ...bang, cues: bang.cues.filter((_, j) => j !== i) });
                        }}
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  );
                })}
                <div style={{ height: Math.max(0, cues.length - hangCuoi) * CAO_HANG }} aria-hidden="true" />
              </div>

              <div className="flex items-center gap-2">
                {/* XOÁ CẢ BĂNG — đường lui khi máy nghe ra một băng vô dụng. «Nghe lại» chỉ GHI
                    ĐÈ; không có nút này thì không có cách đưa clip về trạng thái KHÔNG có phụ đề,
                    mà trạng thái ấy quyết định clip có bị nung `ass=` hay không. Undo bắt được. */}
                <Button size="sm" variant="ghost" data-testid="phu-de-xoa-het" onClick={() => ghiBang(null)}>
                  {t('Remove subtitles')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    void nativeSaveTextFile(`${segment.rawFileName ?? segment.tag}.srt`, vietSrt(bang.cues));
                  }}
                >
                  {t('Save .srt')}
                </Button>
              </div>
            </section>

            {/* ══ KIỂU CHỮ — gập lại, ĐỨNG DƯỚI bảng dòng: nghe → sửa tên riêng → đọc lại từng
                dòng → RỒI mới chỉnh cho đẹp. ⚠️ MỖI Ô LÀ MỘT FILE RA KHÁC (nửa sau ô 13 con dấu). */}
            <Disclosure
              tone="sunken"
              /* Cùng bán kính với hai nhóm trên (`rounded-card` đè `rounded-control` của tone sunken)
                 — ba khối chìm một hình, khối này chỉ khác ở chỗ gập được. */
              className="rounded-card"
              summary={`${t('Style')} · ${hd.fontSize}px · ${nhanViTri}${nhanTheoTu ? ` · ${nhanTheoTu}` : ''}`}
              data-phu-de-nhom="kieu"
            >
              <div className="flex flex-col gap-2 pt-1">
                {/* HM-FC-18 — CÁCH CHỮ HIỆN: đứng ĐẦU khối vì nó đổi cả kiểu phụ đề, không chỉ một nét. Mốc
                    từng từ từ lượt nghe có «Mốc từng từ»; dòng thiếu mốc thì chữ chạy đều theo ký tự (nói ra). */}
                <Field label={t('Words appear')}>
                  <SegmentedControl<NonNullable<KieuPhuDe['theoTu']>>
                    size="sm"
                    fullWidth
                    value={hd.theoTu}
                    data-phu-de-theo-tu
                    options={[
                      { value: 'dong', label: t('Whole line') },
                      { value: 'karaoke', label: t('Highlight as spoken') },
                      { value: 'hienDan', label: t('Reveal word by word') },
                    ]}
                    onChange={(v) => ghiKieu({ theoTu: v })}
                  />
                </Field>
                {hd.theoTu === 'karaoke' ? (
                  <Field label={t('Spoken color')}>
                    <ColorPickerPopover label={t('Spoken color')} value={hd.mauTo} onChange={(hex) => ghiKieu({ mauTo: hex })} />
                  </Field>
                ) : null}
                {hd.theoTu !== 'dong' ? (
                  soCoMocTu < cues.length ? (
                    <Callout
                      tone="info"
                      size="sm"
                      data-phu-de-thieu-moc-tu
                      /* Cột inspector 360–420 px: nút ~190 px bên phải ép câu thành sáu dòng — nút xuống dưới thân. */
                      actionsBelow
                      actions={
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={dangChay || !coModel}
                          onClick={() => {
                            setGhiMocTuChon(true);
                            void nghe(true);
                          }}
                        >
                          {t('Listen again with word timing')}
                        </Button>
                      }
                    >
                      {`${t('{n} of {m} lines have word timing.', { n: soCoMocTu, m: cues.length })} ${t('Lines without word timing move evenly by letter count. Listen again with word timing to follow the speech.')}`}
                    </Callout>
                  ) : (
                    <p className="text-caption text-ink-soft" data-phu-de-du-moc-tu>
                      {t('{n} of {m} lines have word timing.', { n: soCoMocTu, m: cues.length })}
                    </p>
                  )
                ) : null}
                <Field
                  label={t('Font')}
                  htmlFor="phu-de-font"
                  info={t('Fonts checked for Vietnamese accents on this Mac. libass falls back silently to another font if it cannot find the one it is asked for, and the words then come out a different size.')}
                >
                  {/* Ba họ chung đứng đầu (cùng ba khoá `FONT_ASS`), rồi tập font có dấu tiếng
                      Việt của `FONT_PHU_DE_VIET`; `fontId` thắng `fontFamily` khi cùng có mặt. */}
                  <Select
                    id="phu-de-font"
                    size="sm"
                    value={giaTriFont}
                    data-phu-de-font
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v.startsWith(HO_CHU)) {
                        ghiKieu({ fontFamily: v.slice(HO_CHU.length) as KieuPhuDe['fontFamily'], fontId: undefined });
                      } else {
                        ghiKieu({ fontId: v });
                      }
                    }}
                  >
                    <option value={`${HO_CHU}sans`}>{t('Sans')}</option>
                    <option value={`${HO_CHU}serif`}>{t('Serif')}</option>
                    <option value={`${HO_CHU}script`}>{t('Script')}</option>
                    {FONT_PHU_DE_VIET.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Slider
                  label={t('Font size')}
                  value={hd.fontSize}
                  /* Cùng miền mà `docBangPhuDe` (projectSchema.ts) kẹp lúc đọc file dự án. */
                  min={6}
                  max={200}
                  format={(v) => `${v}px`}
                  data-phu-de-font-size
                  onChange={(v) => ghiKieu({ fontSize: v })}
                />
                <div className="grid grid-cols-2 gap-2">
                  <SettingRow label={t('Bold')} on={hd.bold} onToggle={() => ghiKieu({ bold: !hd.bold })} className={LOP_HANG_TREN_NEN_CHIM} />
                  <SettingRow label={t('Italic')} on={hd.italic} onToggle={() => ghiKieu({ italic: !hd.italic })} className={LOP_HANG_TREN_NEN_CHIM} />
                </div>
                <Field label={t('Text color')}>
                  <ColorPickerPopover label={t('Text color')} value={hd.color} onChange={(hex) => ghiKieu({ color: hex })} />
                </Field>
                <Slider
                  label={t('Opacity')}
                  value={Math.round(hd.opacity * 100)}
                  format={(v) => `${v}%`}
                  onChange={(v) => ghiKieu({ opacity: v / 100 })}
                />
                {/* VIỀN MẶC ĐỊNH LÀ 2, KHÔNG PHẢI 0: phụ đề đi qua váy cưới trắng, tường nhà thờ
                    sáng, trời — chữ trắng không viền biến mất ở đúng những cảnh ấy. */}
                <Slider
                  label={t('Outline width')}
                  value={hd.strokeWidth}
                  min={0}
                  max={20}
                  step={0.5}
                  format={(v) => `${v}px`}
                  data-phu-de-stroke
                  onChange={(v) => ghiKieu({ strokeWidth: v })}
                />
                {hd.strokeWidth > 0 ? (
                  <Field label={t('Outline color')}>
                    <ColorPickerPopover
                      label={t('Outline color')}
                      value={hd.strokeColor}
                      onChange={(hex) => ghiKieu({ strokeColor: hex })}
                    />
                  </Field>
                ) : null}
                <SettingRow
                  label={t('Drop shadow')}
                  on={hd.shadow}
                  onToggle={() => ghiKieu({ shadow: !hd.shadow })}
                  className={LOP_HANG_TREN_NEN_CHIM}
                />
                {hd.shadow ? (
                  <Slider
                    label={t('Shadow depth')}
                    value={hd.shadowDepth}
                    min={0}
                    max={10}
                    step={0.5}
                    format={(v) => `${v}px`}
                    onChange={(v) => ghiKieu({ shadowDepth: v })}
                  />
                ) : null}
                <SettingRow
                  label={t('Background box')}
                  on={hd.box}
                  onToggle={() => ghiKieu({ box: !hd.box })}
                  className={LOP_HANG_TREN_NEN_CHIM}
                />
                {hd.box ? (
                  <>
                    <Field label={t('Box color')}>
                      <ColorPickerPopover
                        label={t('Box color')}
                        value={hd.boxColor}
                        onChange={(hex) => ghiKieu({ boxColor: hex })}
                      />
                    </Field>
                    <Slider
                      label={t('Box opacity')}
                      value={Math.round(hd.boxOpacity * 100)}
                      format={(v) => `${v}%`}
                      onChange={(v) => ghiKieu({ boxOpacity: v / 100 })}
                    />
                  </>
                ) : null}
                <Field label={t('Alignment')}>
                  <SegmentedControl<NonNullable<KieuPhuDe['align']>>
                    size="sm"
                    fullWidth
                    value={hd.align}
                    data-phu-de-align
                    options={[
                      { value: 'left', label: <AlignLeft className="size-4" />, title: t('Align left'), 'aria-label': t('Align left') },
                      { value: 'center', label: <AlignCenter className="size-4" />, title: t('Align center'), 'aria-label': t('Align center') },
                      { value: 'right', label: <AlignRight className="size-4" />, title: t('Align right'), 'aria-label': t('Align right') },
                    ]}
                    onChange={(v) => ghiKieu({ align: v })}
                  />
                </Field>
                {/* VỊ TRÍ — ASS `Alignment = canLe + {duoi:0, giua:3, tren:6}` + `MarginV`:
                    đây là thứ đường `ass=` LÀM ĐƯỢC, không phải một ô positionX/Y hứa suông. */}
                <Field label={t('Position')}>
                  <SegmentedControl<NonNullable<KieuPhuDe['viTri']>>
                    size="sm"
                    fullWidth
                    value={hd.viTri}
                    data-phu-de-vi-tri
                    options={[
                      { value: 'duoi', label: t('Bottom') },
                      { value: 'giua', label: t('Middle') },
                      { value: 'tren', label: t('Top') },
                    ]}
                    onChange={(v) => ghiKieu({ viTri: v })}
                  />
                </Field>
                <Slider
                  label={t('Vertical margin')}
                  value={hd.leDoc}
                  min={0}
                  max={300}
                  format={(v) => `${v}px`}
                  onChange={(v) => ghiKieu({ leDoc: v })}
                />
                <Slider
                  label={t('Side margin')}
                  value={hd.leNgang}
                  min={0}
                  max={400}
                  format={(v) => `${v}px`}
                  onChange={(v) => ghiKieu({ leNgang: v })}
                />
                {/* Bỏ MỌI ghi đè của clip ⇒ kiểu hiệu dụng rơi về mặc định dự án (rồi mặc định app). */}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!bang.kieu || Object.keys(bang.kieu).length === 0}
                  onClick={() => {
                    /* Bỏ ĐÚNG `kieu` — mọi trường khác của băng đi nguyên. Bản cũ dựng lại băng từ ba trường
                       kể tên ⇒ trường thêm sau (vùng lời W02) rụng IM LẶNG và «Chẻ theo cảnh» lại chẻ giữa lời. */
                    const { kieu: _bo, ...conLai } = bang;
                    ghiBang(conLai);
                  }}
                >
                  {t('Use project default')}
                </Button>
              </div>
            </Disclosure>
          </>
        ) : null}
      </div>
    </Card>
  );
}
