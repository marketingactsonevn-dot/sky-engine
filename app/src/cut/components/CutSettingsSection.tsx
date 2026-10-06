/**
 * MỤC «FAST CUT» TRONG TRUNG TÂM CẤU HÌNH — bơm qua slot `cutSlot` (ControlCenter không biết store
 * CUT; vỏ app bơm cụm này vào, cùng lẽ `overlaySlot`).
 *
 * 05/09 (Config Hub design lại, feedback mục 3): năm section dưới đây nay CHIA VÀO BA TAB của hub —
 * «Engine & model» (1 + 5) · «Mặc định» (2 + 3 + câu ⌘S) · «Nâng cao» (4). Tab do context `hubTab`
 * nói; không có context thì vẽ đủ cả năm như trước. Thứ tự và nội dung từng section không đổi.
 *
 * KHUÔN NĂM SECTION (chuẩn hoá 04/09), đúng thứ tự:
 *   1. Engine & model — `EngineBlock` FFmpeg (withApp; `detail` = bốn hàng năng lực) + `ModelCard`
 *      whisper + thư mục model (`ModelRootRow`). Từ 04/09 ĐÂY LÀ NƠI DUY NHẤT tải/xoá/dời model
 *      nghe — panel Phụ đề chỉ chỉ đường về đây, và tải luôn đi qua hộp xác nhận.
 *   2. Thư mục — thư mục xuất clip (`PathField`).
 *   3. Mặc định — chế độ cắt CHO PHIÊN NÀY (`mode` cố ý không lưu), ghi manifest, ghi đè, bắt dính.
 *   4. Nâng cao — ba `Disclosure` đóng: Cột nhật ký quay (`LogSchemaEditor`) · Xoá
 *      watermark (11 ô) · Dựng highlight (6 ô). Summary nêu giá trị chính.
 *   5. Thông tin kỹ thuật — đường ffmpeg/whisper-cli; nút «Kiểm tra bản app mới» đã ở EngineBlock.
 *   Nhóm «Hệ thống» (CUT VERSION/BUILD/CAN CUT) BỎ: build đã ở chân drawer.
 *
 * Thiết lập TỰ LƯU khi đổi (`host.initCutSettings`). Câu «Danh sách cắt không tự lưu — ⌘S» giữ
 * thường trực: ranh giới mất dữ liệu (chỉ đúng ba câu như thế được thường trực).
 *
 * IPC whisper đi qua `engine/nativeModel.ts` (lô 1: catalog ghim bên Rust, webview chỉ gửi `id`);
 * tiến độ tải/dời sống ở `lib/modelRegistry` để đóng drawer không mất số.
 */
import { useCallback, useEffect, useState } from 'react';
import { Captions, Folder, Package, Scissors, Sparkles, Stamp, Table2 } from 'lucide-react';
import { useStore } from '../store/useStore';
import { engine, isDesktop, nativeFfmpegStatus, nativeWatermarkCapabilities, type WatermarkCapabilities } from '../engine';
import {
  huyViecPhuDe, onTienDoPhuDe, whisperChonKho, whisperChonModel, whisperDatKho, whisperStatus,
  whisperTaiModel, whisperXoaModel, type ModelNghe, type TrangThaiNghe,
} from '../engine/nativeModel';
import { selectOutputFolder } from '../services/mediaExportService';
import { useHienOTab } from '../../lib/hubTab';
import { useT } from '../../lib/i18n';
import { useKiemBanApp } from '../../lib/useKiemBanApp';
import { useModelRegistry } from '../../lib/modelRegistry';
import { formatBytes } from '../../lib/formatBytes';
import {
  Button, Callout, Field, HubMuc, Input, PathField, SegmentedControl, SettingRow,
} from './ui';
import { EngineBlock } from '../../components/EngineBlock';
import { ModelCard, type ModelCardState } from '../../components/model/ModelCard';
import { ModelRootRow } from '../../components/model/ModelRootRow';
import { ChiTietKho } from '../../components/model/ChiTietKho';
import { ConfirmDownloadDialog } from '../../components/model/ConfirmDownloadDialog';
import { LogSchemaEditor } from './LogSchemaEditor';
/* Hợp đồng ThamSoDo/ThamSoXoa của `src-tauri/src/watermark/thamso.rs` — tên trường PHẢI trùng
   bên Rust, xem đầu `core/watermark.ts`. */
import { MAC_DINH_THAM_SO, type ThamSoWatermark } from '../core/watermark';
import { docThamSoWatermark, ghiThamSoWatermark } from '../services/watermarkSettings';
import {
  docThamSoHighlight, ghiThamSoHighlight, THAM_SO_HIGHLIGHT_MAC_DINH,
  type DoDaiDichHL, type ThamSoHighlight,
} from '../services/highlightSettings';

interface FfmpegState {
  ok: boolean;
  path: string;
  version: string;
}

/**
 * `ffmpeg -version` in cả đoạn văn; khối Engine cần MỘT con số cạnh tên engine — lấy token thứ
 * ba của dòng đầu, lạ thì trả nguyên dòng đầu (dài nhưng THẬT, không bịa «unknown»).
 */
function nhanFfmpeg(raw: string): string {
  const dongDau = raw.split('\n', 1)[0]?.trim() ?? '';
  const phan = dongDau.split(/\s+/);
  return phan[0] === 'ffmpeg' && phan[1] === 'version' && phan[2] ? phan[2] : dongDau;
}

/**
 * MỘT Ô SỐ của khối tham số. `<Input type="number">` chứ không `<Slider>`: đây là NGƯỠNG người
 * dùng gõ khi đã có con số trong đầu. `min`/`max` chỉ chặn bàn phím — Rust kẹp (§I-6).
 */
function SoRow({ id, label, hint, value, min, max, step = 1, onChange }: {
  id: string; label: string; hint?: string; value: number; min: number; max: number; step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <Field label={label} htmlFor={id} info={hint}>
      <Input
        id={id}
        size="sm"
        mono
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          // Ô rỗng cho NaN — giữ giá trị cũ, đừng đẩy NaN xuống localStorage rồi xuống IPC.
          if (Number.isFinite(n)) onChange(n);
        }}
      />
    </Field>
  );
}

/* Tai nghe `phude-progress` toàn module, treo MỘT lần: sự kiện tiến độ về sổ toàn app kể cả khi
   thẻ đã unmount. `task_id` phải trùng việc đang ghi trong sổ — nhịp lạ (lượt nghe) bỏ qua. */
let daNghe = false;
function nghePhuDe(): void {
  if (daNghe) return;
  daNghe = true;
  void onTienDoPhuDe((e) => {
    const reg = useModelRegistry.getState();
    if (reg.ho !== 'whisper' || reg.taskId !== e.task_id) return;
    if (e.ket === 'loi') reg.loiViec(e.chu);
    else if (e.ket === null) reg.tienDo({ phanTram: e.phan_tram });
  }).catch(() => { daNghe = false; });
}

export function CutSettingsSection() {
  const t = useT();
  const cutSettings = useStore((s) => s.cutSettings);
  const setCutSettings = useStore((s) => s.setCutSettings);
  const autoSnapping = useStore((s) => s.autoSnapping);
  const toggleAutoSnapping = useStore((s) => s.toggleAutoSnapping);

  const [ffmpeg, setFfmpeg] = useState<FfmpegState | null>(null);
  const [wmNangLuc, setWmNangLuc] = useState<WatermarkCapabilities | null>(null);
  const [nghe, setNghe] = useState<TrangThaiNghe | null>(null);
  const [loiKho, setLoiKho] = useState<string | null>(null);
  /** Model đang được hỏi «tải về?» — `null` = hộp đóng. */
  const [hoiTai, setHoiTai] = useState<ModelNghe | null>(null);
  const [wm, setWm] = useState<ThamSoWatermark>(MAC_DINH_THAM_SO);
  useEffect(() => setWm(docThamSoWatermark()), []);
  const doiWm = (patch: Partial<ThamSoWatermark>) => {
    setWm((cu) => { const moi = { ...cu, ...patch }; ghiThamSoWatermark(moi); return moi; });
  };
  const [hl, setHl] = useState<ThamSoHighlight>(THAM_SO_HIGHLIGHT_MAC_DINH);
  useEffect(() => setHl(docThamSoHighlight()), []);
  const doiHl = (patch: Partial<ThamSoHighlight>) => {
    setHl((cu) => { const moi = { ...cu, ...patch }; ghiThamSoHighlight(moi); return moi; });
  };
  const [folderNote, setFolderNote] = useState('');
  const kiemApp = useKiemBanApp();
  /* Tab đang mở của Config Hub (05/09): section này giữ MỘT instance (một lượt hỏi FFmpeg/whisper,
     một bản tham số watermark/highlight) và chỉ vẽ phần thuộc tab ấy. Ngoài provider (gate dựng
     trần) cả ba đều `true` — trông y như trước. */
  const oEngine = useHienOTab('engine');
  const oMacDinh = useHienOTab('macdinh');
  const oNangCao = useHienOTab('nangcao');

  /* Sổ tải toàn app — selector trả nguyên thuỷ. */
  const regHo = useModelRegistry((s) => s.ho);
  const regArtifact = useModelRegistry((s) => s.artifactId);
  const regViec = useModelRegistry((s) => s.viec);
  const regTrangThai = useModelRegistry((s) => s.trangThai);
  const regPhanTram = useModelRegistry((s) => s.phanTram);
  const regDaTai = useModelRegistry((s) => s.daTai);
  const regTong = useModelRegistry((s) => s.tong);
  const regTocDo = useModelRegistry((s) => s.tocDoBps);
  const regEta = useModelRegistry((s) => s.etaSec);
  const regLoi = useModelRegistry((s) => s.loi);
  const regTaskId = useModelRegistry((s) => s.taskId);
  const nhipKetThuc = useModelRegistry((s) => s.nhipKetThuc);
  const dangBan = regHo !== null;

  /* Hỏi lại MỖI LẦN mount (= mỗi lần mở Trung tâm cấu hình) và sau mỗi việc kết thúc. */
  useEffect(() => {
    if (!isDesktop) return;
    nghePhuDe();
    let cancelled = false;
    void Promise.allSettled([
      nativeFfmpegStatus().then((s) => { if (!cancelled) setFfmpeg(s); }),
      nativeWatermarkCapabilities().then((s) => { if (!cancelled) setWmNangLuc(s); }),
      whisperStatus().then((s) => { if (!cancelled) setNghe(s); }),
    ]).then((r) => {
      if (cancelled) return;
      if (r[0].status === 'rejected') setFfmpeg({ ok: false, path: '', version: '' });
      if (r[1].status === 'rejected') setWmNangLuc({ co_ffmpeg: false, duong_ffmpeg: '', co_lama: false });
      if (r[2].status === 'rejected') setNghe(null);
    });
    return () => { cancelled = true; };
  }, [nhipKetThuc]);

  const handlePickFolder = async () => {
    const choice = await selectOutputFolder();
    if (choice.status === 'selected') {
      setCutSettings({ outputDir: choice.path });
      setFolderNote('');
    } else if (choice.status === 'unsupported') {
      setFolderNote(choice.reason);
    } else {
      setFolderNote('');
    }
  };

  /* ── Model nghe: artifact đang chọn + trạng thái thẻ ─────────────────────────────────── */
  const idChon = nghe ? (nghe.model_chon ?? nghe.mac_dinh) : null;
  const model = nghe?.models.find((m) => m.id === idChon) ?? null;
  const laViecNay = regHo === 'whisper' && regViec === 'tai' && regArtifact === model?.id;
  const trangThaiThe: ModelCardState = !isDesktop
    ? 'missing'
    : nghe === null || model === null
      ? 'checking'
      : laViecNay
        ? (regTrangThai === 'failed' ? 'error' : regTrangThai === 'verifying' ? 'verifying' : 'downloading')
        : regHo === 'whisper' && regViec === 'doi-kho'
          ? 'moving'
          : model.trang_thai === 'da-cai' ? 'installed'
            : model.trang_thai === 'dang-tai' ? 'paused'
              : model.trang_thai === 'sai-co' ? 'error' : 'missing';

  const batDauTai = useCallback((m: ModelNghe) => {
    setHoiTai(null);
    const taskId = `whisper-tai-${Date.now()}`;
    useModelRegistry.getState().batDau({ ho: 'whisper', artifactId: m.id, viec: 'tai', taskId, tong: m.so_byte });
    whisperTaiModel(taskId, m.id)
      .then(() => useModelRegistry.getState().ketThuc('xong'))
      .catch((e: unknown) => {
        const cau = typeof e === 'string' ? e : (e as Error)?.message ?? String(e);
        // Huỷ tay không phải lỗi — `.part` còn, lần sau nối tiếp.
        if (/cancel|huỷ|huy/i.test(cau)) useModelRegistry.getState().ketThuc('huy');
        else useModelRegistry.getState().loiViec(cau);
      });
  }, []);

  const xoa = useCallback((id: string) => {
    whisperXoaModel(id).then(setNghe).catch((e: unknown) => setLoiKho(String((e as Error)?.message ?? e)));
  }, []);

  const chonModel = useCallback((id: string) => {
    whisperChonModel(id).then((s) => {
      setNghe(s);
      const m = s.models.find((x) => x.id === id);
      if (m && m.trang_thai !== 'da-cai') setHoiTai(m);
    }).catch((e: unknown) => setLoiKho(String((e as Error)?.message ?? e)));
  }, []);

  /* Đổi = chỉ TRỎ · Dời = chép file (tiến độ về sổ qua task `whisper-doi-kho` của Rust). */
  const doiKho = useCallback((chuyenFile: boolean) => {
    setLoiKho(null);
    whisperChonKho().then((kho) => {
      if (kho === null) return;
      if (chuyenFile) {
        useModelRegistry.getState().batDau({ ho: 'whisper', artifactId: idChon ?? '', viec: 'doi-kho', taskId: 'whisper-doi-kho', tong: 0 });
      }
      return whisperDatKho(kho, chuyenFile)
        .then((s) => { setNghe(s); if (chuyenFile) useModelRegistry.getState().ketThuc('xong'); })
        .catch((e: unknown) => {
          if (chuyenFile) useModelRegistry.getState().ketThuc();
          setLoiKho(String((e as Error)?.message ?? e));
        });
    }).catch((e: unknown) => setLoiKho(String((e as Error)?.message ?? e)));
  }, [idChon]);

  const busyReason = dangBan ? t('A download is running — wait for it to finish first.') : undefined;
  const conThieu = hoiTai ? Math.max(0, hoiTai.so_byte - hoiTai.byte_co) : 0;

  return (
    <div className="flex flex-col gap-4 empty:hidden">
      {/* ══ Tab «Engine & model» — engine · model nghe · thư mục model · chi tiết kỹ thuật ═══ */}
      {oEngine ? (
        <>
          {/* ── 1. Engine & model ────────────────────────────────────────────────────────────
                 Nhãn mục + neo `data-hub-muc="engine"` nằm TRONG `EngineBlock` (05/09 vòng 4) —
                 khối ấy vốn đã tự vẽ «Engine & model»; thêm một nhãn ở đây là hai dòng chồng nhau. */}
          <EngineBlock
            engineName="FFmpeg (GPL v3)"
            version={!isDesktop ? '' : ffmpeg === null ? null : ffmpeg.ok ? nhanFfmpeg(ffmpeg.version) : ''}
            missingLabel={isDesktop ? undefined : t('installed app only')}
            /* BỐN NĂNG LỰC XẾP NGANG (06/09 v7). Trước hôm nay chúng là bốn `HangNangLuc`
               DỰNG ĐỨNG trong `detail`, và ở drawer 448 px cột giá trị hẹp tới mức ĐO ĐƯỢC ba
               chip bị cắt cụt thành «ĐANG KIỂM…» — người đọc mất đúng cái chữ họ cần.
               «Render và sóng âm» KHÔNG có ô riêng: engine của nó CHÍNH LÀ FFmpeg ở ô phiên bản,
               nên nó là dòng phụ của ô ấy. Bốn ô cho bốn năng lực, không ô nào nói hai lần. */
            phienBanPhu={t('Render and waveform')}
            soLieu={[
              {
                nhan: t('Build highlight'),
                gia: t('Ready'),
                tone: 'ok',
                /* `phu` của ba ô kia là TÊN ENGINE (FFmpeg removelogo · whisper.cpp · FFmpeg).
                   Dựng highlight chạy bằng mã của chính app, không có engine bên thứ ba nào để
                   gọi tên — nên ô này nói đúng điều còn lại đáng nói, và nói ngắn: `check:chu`
                   đếm văn xuôi thường trực của hub theo ký tự, và câu «Chấm điểm cảnh + phân
                   tích nhịp tại máy» (39 ký) đẩy Fast Cut từ 293 lên 332 trên trần 310. */
                phu: t('Runs on this Mac'),
              },
              {
                nhan: t('Remove watermark'),
                gia: wmNangLuc === null ? t('Checking…') : wmNangLuc.co_lama ? t('Ready') : wmNangLuc.co_ffmpeg ? t('Fast only') : t('Missing'),
                tone: wmNangLuc?.co_lama ? 'ok' : 'warn',
                phu: wmNangLuc?.co_lama ? 'LaMa + FFmpeg' : 'FFmpeg removelogo',
              },
              {
                nhan: t('Transcript'),
                gia: nghe === null ? t('Checking…') : !nghe.co_bo_nghe ? t('Missing') : trangThaiThe === 'installed' ? t('Ready') : t('Missing'),
                tone: nghe?.co_bo_nghe && trangThaiThe === 'installed' ? 'ok' : 'warn',
                phu: `whisper.cpp · ${model?.nhan ?? '—'}`,
              },
            ]}
            mode="withApp"
            checking={kiemApp.checking}
            checkResult={kiemApp.message}
            checkFound={kiemApp.found}
            onCheck={kiemApp.check}
          />

          {/* NHÃN MỤC CỦA KHU MODEL (05/09 vòng 4, CH-02) — Retouch có «Model AI · 7», MiniMax có
              «Gói model · 2»; ở đây thẻ whisper mọc thẳng dưới khối engine, không nhãn. Con số là
              hằng có thật: Fast Cut có ĐÚNG một họ model (nghe), catalog nhiều bản là chuyện của
              nút «Dùng model khác…» bên trong thẻ. */}
          <HubMuc
            data-hub-muc="cut-model"
            icon={<Package />}
            title={t('AI models')}
            meta={t('{n} models', { n: 1 })}
            khung={false}
          >

          {/* HÀNG MODEL CỦA FAST CUT VỀ ĐÚNG KHUÔN ② (05/09 vòng 4, CH-02).
              Vòng 3 cố ý KHÔNG truyền `capability` ở đây — Đại ca chưa phàn nàn về màn này, và
              đổi nó là đổi ba màn cho không. Vòng 4 thì lệnh nguyên văn đòi «dùng chung ngôn ngữ
              thiết kế cho card/hàng setting… ở cả bốn workspace», nên nó vào khuôn:
                · «Phụ đề tự động» là KHẢ NĂNG ⇒ vai chính (trước là `unlocks` ở dòng phụ);
                · `ModelRootRow` KHÔNG còn nằm trần dưới thẻ — đúng cái «ba khối rời» mà §Q10
                  đã cấm ở Retouch nhưng màn này vẫn giữ;
                · «Chi tiết kỹ thuật» (đường ffmpeg + đường whisper-cli) nhập vào cùng khối ấy. */}
          <ModelCard
            capability={t('Auto subtitles')}
            capabilityIcon={<Captions />}
            name={model?.nhan ?? t('Speech model (whisper)')}
            code={model?.id}
            state={trangThaiThe}
            sizeLabel={model ? formatBytes(model.so_byte) : '—'}
            folder={nghe?.kho_model}
            progress={laViecNay
              ? { percent: regPhanTram, downloaded: regDaTai, total: regTong, speedBps: regTocDo, etaSec: regEta }
              : trangThaiThe === 'paused' && model
                ? { percent: Math.round((model.byte_co / model.so_byte) * 100), downloaded: model.byte_co, total: model.so_byte }
                : null}
            errorText={trangThaiThe === 'error'
              ? (laViecNay ? regLoi : t('The file on disk has the wrong size — download it again.'))
              : null}
            errorCode={regLoi}
            warning={model && model.min_ram_gb > 0 ? t('Needs about {gb} GB of free RAM while transcribing.', { gb: model.min_ram_gb }) : null}
            busyReason={busyReason}
            onDownload={model && isDesktop ? () => setHoiTai(model) : undefined}
            onResume={model && isDesktop ? () => setHoiTai(model) : undefined}
            onRetry={model && isDesktop ? () => { useModelRegistry.getState().ketThuc(); setHoiTai(model); } : undefined}
            onCancel={laViecNay && regTaskId ? () => void huyViecPhuDe(regTaskId).catch(() => undefined) : undefined}
            onDelete={model && isDesktop ? () => xoa(model.id) : undefined}
            alternatives={nghe?.models.map((m) => ({ id: m.id, label: m.nhan, sizeLabel: formatBytes(m.so_byte), installed: m.trang_thai === 'da-cai' }))}
            onPickAlternative={isDesktop ? chonModel : undefined}
            footer={(
              <ChiTietKho
                soLieu={[
                  { nhan: t('Runtime'), gia: 'whisper.cpp', mono: true },
                  ffmpeg?.ok ? { nhan: t('Engine'), gia: `FFmpeg ${nhanFfmpeg(ffmpeg.version)}`, mono: true } : null,
                ]}
                thuMuc={(
                  <ModelRootRow
                    path={nghe?.kho_model ?? ''}
                    wrap
                    info={t('Speech models live outside the app, so an app update never re-downloads them. Move… copies the files, then removes the old copy.')}
                    onChange={isDesktop ? () => doiKho(false) : undefined}
                    onMove={isDesktop ? () => doiKho(true) : undefined}
                    busyReason={!isDesktop ? t('Available in the desktop app.') : busyReason}
                    error={loiKho}
                    errorCode={loiKho}
                  />
                )}
                them={isDesktop ? (
                  <>
                    {ffmpeg?.ok ? <PathField label="FFmpeg" path={ffmpeg.path} wrap /> : null}
                    {nghe?.duong_bo_nghe ? <PathField label="whisper.cpp" path={nghe.duong_bo_nghe} wrap /> : null}
                  </>
                ) : (
                  <Callout tone="warn" size="sm">
                    {engine.capabilities.limitation ?? t('This build validates and plans the cut; the desktop build performs it.')}
                  </Callout>
                )}
              />
            )}
          />
          <ConfirmDownloadDialog
            open={hoiTai !== null}
            name={hoiTai?.nhan ?? ''}
            code={hoiTai?.id}
            sizeLabel={hoiTai ? formatBytes(hoiTai.so_byte) : ''}
            needMoreLabel={hoiTai && hoiTai.byte_co > 0 ? formatBytes(conThieu) : null}
            freeAfterLabel={hoiTai && nghe ? formatBytes(nghe.trong_byte - conThieu) : null}
            folder={nghe?.kho_model}
            warning={hoiTai && nghe && nghe.trong_byte < conThieu ? t('Not enough free space on that drive.') : null}
            onConfirm={() => { if (hoiTai) batDauTai(hoiTai); }}
            onClose={() => setHoiTai(null)}
          />
          {/* «KHÔNG THẤY FFMPEG» RA KHỎI KHỐI GẬP (05/09 vòng 4, CH-01/§⑤ + luật TXT-03).
              Nó nằm trong «Chi tiết kỹ thuật» từ 04/09 — tức một lời báo «app này không cắt được
              video» xếp cùng ngăn với hai đường dẫn để tra lỗi. Cảnh báo CHẶN VIỆC phải đứng
              thường trực; hai đường dẫn thì xuống khối chi tiết của thẻ model ngay trên. */}
          {isDesktop && ffmpeg !== null && !ffmpeg.ok ? (
            <Callout tone="error" size="sm" title={t('FFmpeg was not found.')}>
              {t('Install it and make sure it is on your PATH, then restart the app. On macOS:')}{' '}
              <code className="rounded-chip bg-sunken px-1 text-mono">brew install ffmpeg</code>
            </Callout>
          ) : null}
          </HubMuc>
        </>
      ) : null}

      {/* ══ Tab «Mặc định» — thư mục xuất · cắt & timeline · ranh giới ⌘S ═══════════════════ */}
      {oMacDinh ? (
        <>
          {/* ── 2. Thư mục ─────────────────────────────────────────────────────────────────── */}
          <HubMuc data-hub-muc="cut-folders" icon={<Folder />} title={t('Folders')}>
          <PathField
            label={t('Output folder')}
            path={cutSettings.outputDir}
            placeholder={t('Not chosen')}
            info={t('Clips are written here.')}
            onChange={() => void handlePickFolder()}
            changeLabel={t('Change…')}
          />
          {folderNote ? <Callout tone="warn" size="sm">{folderNote}</Callout> : null}
          </HubMuc>

          {/* ── 3. Mặc định ────────────────────────────────────────────────────────────────── */}
          {/* Nhãn nhóm nói VIỆC, không lặp tên tab «Mặc định» ngay dưới chính nó (05/09). */}
          <HubMuc data-hub-muc="cut-defaults" icon={<Scissors />} title={t('Cutting & timeline')}>
          {/* `Field` (nhãn trên, rãnh trọn dòng) chứ không `SettingRow` (nhãn trái, rãnh phải): hai đoạn
              «Sao chép nhanh · Chính xác từng khung» ăn 260 px của hàng 360 px, nhãn còn «Chế…» — đo
              trên ảnh chụp 05/09. Khuôn gốc là SegmentedControl bọc trong Field. */}
          <Field
            label={t('Cut mode for this session')}
            info={t('A copy cut can only begin on a keyframe, so a clip may open up to one keyframe interval early. The end is always exact. Nothing is re-encoded.')}
          >
            <SegmentedControl
              size="sm"
              fullWidth
              value={cutSettings.mode}
              onChange={(mode) => setCutSettings({ mode })}
              options={[
                { value: 'copy', label: t('Fast copy'), title: t('Fast copy - identical quality') },
                { value: 'precise', label: t('Frame exact'), title: t('Frame exact - re-encodes') },
              ]}
            />
          </Field>
          <SettingRow
            label={t('Write manifest.json alongside the clips')}
            on={cutSettings.writeManifest}
            onToggle={() => setCutSettings({ writeManifest: !cutSettings.writeManifest })}
          />
          <SettingRow
            label={t('Overwrite files that already exist')}
            on={cutSettings.overwrite}
            onToggle={() => setCutSettings({ overwrite: !cutSettings.overwrite })}
          />
          {/* KHÔNG `info` trên hàng công tắc: cả hàng là <button>, chấm «?» sẽ là button lồng button. */}
          <SettingRow
            label={t('Snap while dragging')}
            on={autoSnapping}
            onToggle={toggleAutoSnapping}
          />
          {/* GIỮ 10-BIT (HM-FC-16) — CÙNG trường `giu10bit` với hàng trong hộp RENDER (một sự thật, hai cửa). Tắt là
              GỠ khoá (`BAY-FAST-CUT.md` §C-63). Bộ nén chọn ở hộp RENDER, nên khi nó không phải HEVC thì nói
              thẳng công tắc chưa chạm tới file nào (luật «không nút giả»). */}
          <SettingRow
            label={t('Keep 10-bit colour (HEVC Main10)')}
            on={cutSettings.giu10bit === true}
            onToggle={() => setCutSettings({ giu10bit: cutSettings.giu10bit === true ? undefined : true })}
          />
          {cutSettings.giu10bit === true && cutSettings.encoder !== 'hevc' ? (
            <p className="text-caption text-ink-soft">
              {t('Takes effect only with HEVC on the Mac video chip - pick HEVC as the encoder in the Render dialog.')}
            </p>
          ) : null}

          {/* Ranh giới mất dữ liệu — được phép thường trực. */}
          <p className="text-caption text-ink-soft">
            {t('Defaults save themselves. The cut list does not - press ⌘S to save it as a project.')}
          </p>
          </HubMuc>
        </>
      ) : null}

      {/* ══ Tab «Nâng cao» — ba khối gập: cột nhật ký · xoá watermark · dựng highlight ═══════ */}
      {oNangCao ? (
        <>
          {/* ── 4. Nâng cao ──────────────────────────────────────────────────────────────────
                 NHÃN MỤC (05/09 vòng 4, CH-02): tab này mở thẳng vào ba dòng chevron trần, không
                 một chữ nào nói ba khối ấy là gì — trong khi tab Nâng cao của Retouch mở vào một
                 ô tìm + dòng đếm. Một nhãn + một câu ở chấm «?» đủ để hai màn đọc như một họ. */}
          {/* BA MỤC RỜI, KHÔNG PHẢI BA DÒNG CHEVRON TRONG MỘT HỘP (07/09 v8, lệnh Boss «tab
              Advance của Fast Cut đang có 3 mục, cần phân ra rõ»). Trước hôm nay cả ba nằm chung
              một `HubMuc` tên «Nâng cao» — một cái tên KHÔNG nói gì về nội dung, và ba chevron
              dưới nó là ba nhan đề bị hạ xuống hạng dòng. Chúng là ba thứ độc lập: bảng cột của
              nhật ký quay · máy quét watermark · bộ dựng highlight. Ba mục, ba đầu mục.
              Câu giải thích chung không mất: nó về chấm «?» của mục đầu, nơi người đọc gặp trước. */}
          <HubMuc
            data-hub-muc="cut-advanced"
            icon={<Table2 />}
            title={t('Shoot log columns')}
            info={t('Parameters the render actually runs on: the shoot-log columns, the watermark scan and the highlight builder.')}
          >
            <LogSchemaEditor />
          </HubMuc>

          <HubMuc data-hub-muc="cut-watermark" icon={<Stamp />} title={t('Watermark cleanup')} meta={<span className="text-mono">{t('threshold {n}', { n: wm.do.sensitivity })} · {t('{n} frames', { n: wm.do.sampleFrames })}</span>}>
            <div className="@container flex flex-col gap-3">
              <div className="grid gap-3 @sm:grid-cols-2">
                <SoRow id="wm-sensitivity" label={t('Detection threshold')} hint={t('0-100. Higher catches fainter overlays and also more still scenery.')}
                  value={wm.do.sensitivity} min={0} max={100} onChange={(v) => doiWm({ do: { ...wm.do, sensitivity: v } })} />
                <SoRow id="wm-frames" label={t('Frames sampled')} hint={t('3-48. More frames prove a logo is really still; each one is an FFmpeg call.')}
                  value={wm.do.sampleFrames} min={3} max={48} onChange={(v) => doiWm({ do: { ...wm.do, sampleFrames: v } })} />
                <SoRow id="wm-analysis" label={t('Analysis width (px)')} hint={t('80-960. The grid the scan runs on, not the output size.')}
                  value={wm.do.analysisWidth} min={80} max={960} step={2} onChange={(v) => doiWm({ do: { ...wm.do, analysisWidth: v } })} />
                <SoRow id="wm-band" label={t('Edge band (%)')} hint={t('How far in from each edge a region may sit. Gemini / Flow put theirs in a corner.')}
                  value={wm.do.borderBandPercent} min={5} max={100} onChange={(v) => doiWm({ do: { ...wm.do, borderBandPercent: v } })} />
                <SoRow id="wm-minarea" label={t('Smallest region (‰)')} hint={t('‰ is thousandths of the frame. Below this share of it a region is noise, not a logo.')}
                  value={wm.do.minAreaPermille} min={1} max={200} onChange={(v) => doiWm({ do: { ...wm.do, minAreaPermille: v } })} />
                <SoRow id="wm-maxarea" label={t('Largest region (%)')} hint={t('Above this share of the frame it is the background, and removing it removes the video.')}
                  value={wm.do.maxAreaPercent} min={1} max={90} onChange={(v) => doiWm({ do: { ...wm.do, maxAreaPercent: v } })} />
                <SoRow id="wm-maxregions" label={t('Regions per clip')} hint={t('1-8. Raise it only when a clip really carries more than one mark.')}
                  value={wm.do.maxRegions} min={1} max={8} onChange={(v) => doiWm({ do: { ...wm.do, maxRegions: v } })} />
                <SoRow id="wm-padding" label={t('Mask padding (px)')} hint={t('Grows the mask outwards. The anti-aliased halo around the letters lives here.')}
                  value={wm.xoa.paddingPx} min={0} max={256} onChange={(v) => doiWm({ xoa: { ...wm.xoa, paddingPx: v } })} />
                <SoRow id="wm-strength" label={t('Cleanup strength')} hint={t('0-100. Extra smoothing inside the region. 0 is the measured-clean default.')}
                  value={wm.xoa.strength} min={0} max={100} onChange={(v) => doiWm({ xoa: { ...wm.xoa, strength: v } })} />
                <SoRow id="wm-feather" label={t('Feather (px)')} hint={t('How far the smoothing reaches past the region. Only used when strength is above 0.')}
                  value={wm.xoa.featherPx} min={0} max={256} onChange={(v) => doiWm({ xoa: { ...wm.xoa, featherPx: v } })} />
                <SoRow id="wm-quality" label={t('Output quality')} hint={t('1-100, higher is better. Only the cleaned copy is re-encoded.')}
                  value={wm.xoa.quality} min={1} max={100} onChange={(v) => doiWm({ xoa: { ...wm.xoa, quality: v } })} />
              </div>
              <SettingRow
                label={t('Keep the original audio')}
                on={wm.xoa.keepAudio}
                onToggle={() => doiWm({ xoa: { ...wm.xoa, keepAudio: !wm.xoa.keepAudio } })}
              />
              {/* Vùng thủ công là CÔNG TẮC, không phải bốn ô luôn có hiệu lực — `VungThuCong` ở core/watermark.ts. */}
              <SettingRow
                label={t('Use a fixed region instead of detection')}
                on={wm.thuCong.bat}
                onToggle={() => doiWm({ thuCong: { ...wm.thuCong, bat: !wm.thuCong.bat } })}
              />
              {wm.thuCong.bat ? (
                <div className="grid grid-cols-2 gap-3 @sm:grid-cols-4">
                  <SoRow id="wm-x" label="X" value={wm.thuCong.x} min={0} max={16384} onChange={(v) => doiWm({ thuCong: { ...wm.thuCong, x: v } })} />
                  <SoRow id="wm-y" label="Y" value={wm.thuCong.y} min={0} max={16384} onChange={(v) => doiWm({ thuCong: { ...wm.thuCong, y: v } })} />
                  <SoRow id="wm-w" label="W" value={wm.thuCong.w} min={8} max={16384} onChange={(v) => doiWm({ thuCong: { ...wm.thuCong, w: v } })} />
                  <SoRow id="wm-h" label="H" value={wm.thuCong.h} min={8} max={16384} onChange={(v) => doiWm({ thuCong: { ...wm.thuCong, h: v } })} />
                </div>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                className="self-start"
                title={t('Put every watermark setting back to the value the engine was measured with')}
                onClick={() => { ghiThamSoWatermark(MAC_DINH_THAM_SO); setWm(MAC_DINH_THAM_SO); }}
              >
                {t('Reset watermark settings')}
              </Button>
            </div>
          </HubMuc>

          <HubMuc
            data-hub-muc="cut-highlight"
            icon={<Sparkles />}
            title={t('Build highlight')}
            meta={(
              <span className="text-mono">
                {hl.doDaiDich === 'nhac' ? t('Full track') : hl.doDaiDich === 'tuyChinh' ? `${hl.doDaiTuyChinh}s` : `${hl.doDaiDich}s`}
                {' · '}{hl.bpmTay > 0 ? `${hl.bpmTay} bpm` : t('auto bpm')}
              </span>
            )}
          >
            <div className="@container flex flex-col gap-3">
              <Field label={t('Default reel length')} htmlFor="hl-dai">
                <SegmentedControl
                  size="sm"
                  fullWidth
                  value={hl.doDaiDich}
                  onChange={(v) => doiHl({ doDaiDich: v as DoDaiDichHL })}
                  options={[
                    { value: '15', label: '15s' },
                    { value: '30', label: '30s' },
                    { value: '60', label: '60s' },
                    { value: '90', label: '90s' },
                    { value: 'nhac', label: t('Full track') },
                    { value: 'tuyChinh', label: t('Custom') },
                  ]}
                />
              </Field>
              {hl.doDaiDich === 'tuyChinh' ? (
                <SoRow id="hl-custom-duration" label={t('Custom duration (s)')} hint={t('Exact target duration for the highlight. The final cut lands on the nearest beat.')}
                  value={hl.doDaiTuyChinh} min={3} max={3600} step={1} onChange={(v) => doiHl({ doDaiTuyChinh: v })} />
              ) : null}
              <div className="grid gap-3 @sm:grid-cols-2">
                <SoRow id="hl-bpm" label={t('BPM by hand')} hint={t('0 lets the engine detect the tempo. Type a number only when it guesses wrong - a wedding track with rubato, or an intro with no drums.')}
                  value={hl.bpmTay} min={0} max={240} step={0.5} onChange={(v) => doiHl({ bpmTay: v })} />
                <SoRow id="hl-pha" label={t('Phase offset (s)')} hint={t('Nudges the whole beat grid earlier or later. It moves the grid; it does not rebuild it, so a track that speeds up keeps its own timing.')}
                  value={hl.phaTay} min={-10} max={10} step={0.01} onChange={(v) => doiHl({ phaTay: v })} />
                <SoRow id="hl-vol" label={t('Music volume')} hint={t('0-1. The bed is mixed over the clips original sound, not in place of it.')}
                  value={hl.amLuong} min={0} max={1} step={0.05} onChange={(v) => doiHl({ amLuong: v })} />
                <SoRow id="hl-fadein" label={t('Fade in (s)')} hint={t('Applied once, at the very start of the reel - never at a cut.')}
                  value={hl.fadeVao} min={0} max={10} step={0.1} onChange={(v) => doiHl({ fadeVao: v })} />
                <SoRow id="hl-fadeout" label={t('Fade out (s)')} hint={t('Applied once, where the track is cut at the end of the reel. This is the only place the music is ever cut.')}
                  value={hl.fadeRa} min={0} max={10} step={0.1} onChange={(v) => doiHl({ fadeRa: v })} />
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="self-start"
                title={t('Put every Build Highlight setting back to its default')}
                onClick={() => { ghiThamSoHighlight(THAM_SO_HIGHLIGHT_MAC_DINH); setHl(THAM_SO_HIGHLIGHT_MAC_DINH); }}
              >
                {t('Reset Build Highlight settings')}
              </Button>
            </div>
          </HubMuc>
        </>
      ) : null}
    </div>
  );
}
