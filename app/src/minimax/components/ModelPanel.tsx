/**
 * MODELS PANEL — the two packs FL2VA / Ref2VA, drawn with the shared `ModelCard`.
 *
 * CHỈ HAI GÓI, KHÔNG BAO GIỜ CÓ NÚT «Download 498 GB»: repo Hugging Face chứa hai layout song song
 * (~498 GB tổng), SKY chỉ tải theo task package (~144 GB mỗi gói) — `check:minimax:ui-shell` quét
 * DOM để con số 498 không lọt lên màn.
 *
 * BẢY TRẠNG THÁI THẺ (types.ts `MiniMaxPackageState`) ánh xạ sang từ vựng chung của ModelCard.
 * Nút gọi MODELSERVICE THẬT (service → host.ts → Rust); ngoài vỏ Tauri service rơi về chuyển
 * trạng thái thuần để duyệt UI — KHÔNG một URL model nào ở tầng này (`check:minimax:model-ui`).
 *
 * «Tải về» ĐI QUA `ConfirmDownloadDialog` (dung lượng · cần thêm · còn trống · thư mục · giấy phép
 * MiniMax H3 với ô tick) — thay lời hỏi license inline cũ. Rust vẫn là người gác: từ chối
 * `LICENSE_ACCEPTANCE_REQUIRED` mở lại đúng hộp này kèm URL chính thức từ payload.
 *
 * SỐ TRÊN THẺ ĐANG TẢI LÀ SỐ ĐO: chỉ hiện khi bộ tải đang tả ĐÚNG gói này (`dlPackage === pkg`).
 * CHƯA CÓ xoá gói / dời kho: Rust lô 1 không có lệnh — không nút giả.
 */
import * as React from 'react';
import { Clapperboard, Images } from 'lucide-react';
import { ModelCard, type ModelCardState } from '../../components/model/ModelCard';
import { ConfirmDownloadDialog } from '../../components/model/ConfirmDownloadDialog';
import { useT } from '../../lib/i18n';
import type { TFunction } from '../../lib/i18n';
import { MODEL_PACKAGES } from '../core/presets';
import { diskWarning, formatBytes } from '../core/modelFormat';
import type { MiniMaxPackageId, MiniMaxPackageState } from '../core/types';
import {
  acceptLicenseThenDownload,
  cancelDownload,
  dismissLicensePrompt,
  downloadPackage,
  deletePackage,
  layUocTinh,
  pauseDownload,
  resumeDownload,
} from '../services/modelService';
import type { MiniMaxDownloadEstimate } from '../host';
import { useStore } from '../store/useStore';

const THE: Record<MiniMaxPackageState, ModelCardState> = {
  notInstalled: 'missing',
  checking: 'checking',
  downloading: 'downloading',
  paused: 'paused',
  verifying: 'verifying',
  ready: 'installed',
  error: 'error',
};

/** Raw error code → a human sentence (the raw code lives only in the tooltip). */
function humanModelError(t: TFunction, code: string): string {
  if (code.startsWith('MODEL_STATUS_FAILED')) {
    return t('Could not read the model store — restart the app or pick the model folder again in Settings.');
  }
  if (code.includes('MODEL_LAYOUT_INVALID') || code.includes('INTEGRITY_ERROR')) {
    return t('The downloaded files failed verification — press Retry to re-check and repair this pack.');
  }
  if (code.includes('DISK_FULL')) {
    return t('The disk is full — free up space, then press Retry to continue.');
  }
  return t('The download stopped before finishing — press Retry to continue from where it left off.');
}

function PackageCard({ pkg }: { pkg: MiniMaxPackageId }) {
  const t = useT();
  // Một trường một selector, trả nguyên thuỷ — §I-bis-3.
  const fl2vaState = useStore((s) => s.fl2vaState);
  const ref2vaState = useStore((s) => s.ref2vaState);
  const fl2vaErrorCode = useStore((s) => s.fl2vaErrorCode);
  const ref2vaErrorCode = useStore((s) => s.ref2vaErrorCode);
  const fl2vaTotalBytes = useStore((s) => s.fl2vaTotalBytes);
  const ref2vaTotalBytes = useStore((s) => s.ref2vaTotalBytes);
  const fl2vaPresentBytes = useStore((s) => s.fl2vaPresentBytes);
  const ref2vaPresentBytes = useStore((s) => s.ref2vaPresentBytes);
  const modelFreeBytes = useStore((s) => s.modelFreeBytes);
  const modelRoot = useStore((s) => s.modelRoot);
  const modelLicenseAccepted = useStore((s) => s.modelLicenseAccepted);
  const licensePromptPkg = useStore((s) => s.licensePromptPkg);
  // Mảng được gán nguyên khối trong store — tham chiếu ổn định.
  const licenseUrls = useStore((s) => s.licenseUrls);
  const dlPackage = useStore((s) => s.dlPackage);
  const dlPercent = useStore((s) => s.dlPercent);
  const dlDownloadedBytes = useStore((s) => s.dlDownloadedBytes);
  const dlTotalBytes = useStore((s) => s.dlTotalBytes);
  const dlFilesDone = useStore((s) => s.dlFilesDone);
  const dlFilesTotal = useStore((s) => s.dlFilesTotal);
  const dlSpeedBps = useStore((s) => s.dlSpeedBps);
  const dlEtaSec = useStore((s) => s.dlEtaSec);

  const state = pkg === 'fl2va' ? fl2vaState : ref2vaState;
  const errorCode = pkg === 'fl2va' ? fl2vaErrorCode : ref2vaErrorCode;
  const totalBytes = pkg === 'fl2va' ? fl2vaTotalBytes : ref2vaTotalBytes;
  const presentBytes = pkg === 'fl2va' ? fl2vaPresentBytes : ref2vaPresentBytes;
  const coSoDo = dlPackage === pkg;

  const meta = MODEL_PACKAGES[pkg];
  const name = pkg === 'fl2va' ? t('Core Video Pack') : t('Reference Pack');
  const code = pkg === 'fl2va' ? 'FL2VA' : 'Ref2VA';
  const modes = pkg === 'fl2va' ? t('Text to Video · Start Frame · Start + End') : t('Image · Video · Audio references');
  /* KHẢ NĂNG là vai chính (05/09 vòng 4, CH-02) — cùng khuôn ② mà bảy kho Retouch và hàng
     whisper của Fast Cut đang dùng. Tên gói và mã KHÔNG mất: chúng xuống dòng danh tính. */
  const khaNang = pkg === 'fl2va' ? t('Video generation') : t('Generate from a reference');

  /* Hộp xác nhận: mở tay (`hoi`) hoặc do Rust đòi license (`licensePromptPkg === pkg`). */
  const [hoi, setHoi] = React.useState(false);
  const [uocTinh, setUocTinh] = React.useState<MiniMaxDownloadEstimate | null>(null);
  const moHoi = hoi || licensePromptPkg === pkg;
  const canLicense = licensePromptPkg === pkg || modelLicenseAccepted !== true;

  const batDauHoi = () => {
    setUocTinh(null);
    setHoi(true);
    void layUocTinh(pkg).then(setUocTinh);
  };
  const dong = () => {
    setHoi(false);
    if (licensePromptPkg === pkg) dismissLicensePrompt();
  };
  const xacNhan = () => {
    setHoi(false);
    // Đã tick giấy phép (khi cần) ⇒ ghi nhận rồi tải; không thì tải thẳng — Rust vẫn gác.
    if (canLicense) void acceptLicenseThenDownload(pkg);
    else void downloadPackage(pkg);
  };

  /* Cảnh báo đĩa CHỈ KHUYÊN, KHÔNG CHẶN — từ số đo thật; thiếu số đo thì không bịa. */
  const canhBaoDia = state !== 'ready' && state !== 'checking' && diskWarning(modelFreeBytes, totalBytes, presentBytes) === true
    ? t('Low disk space: after this pack the drive would drop below the 400 GB safety margin. You can still continue.')
    : null;

  return (
    <>
      <ModelCard
        capability={khaNang}
        capabilityIcon={pkg === 'fl2va' ? <Clapperboard /> : <Images />}
        name={name}
        code={code}
        state={THE[state]}
        sizeLabel={`~${meta.approxSizeGb} GB`}
        unlocks={modes}
        folder={modelRoot ?? undefined}
        progress={(state === 'downloading' || state === 'paused')
          ? (coSoDo
            ? { percent: dlPercent, downloaded: dlDownloadedBytes, total: dlTotalBytes, speedBps: dlSpeedBps, etaSec: dlEtaSec, filesDone: dlFilesDone, filesTotal: dlFilesTotal }
            : { percent: null })
          : null}
        errorText={state === 'error' && errorCode !== null ? humanModelError(t, errorCode) : null}
        errorCode={errorCode}
        warning={canhBaoDia}
        onDownload={licensePromptPkg === pkg ? undefined : batDauHoi}
        onPause={() => void pauseDownload(pkg)}
        onResume={() => void resumeDownload(pkg)}
        onCancel={() => void cancelDownload(pkg)}
        onRetry={() => void resumeDownload(pkg)}
        onDelete={state === 'ready' ? () => void deletePackage(pkg) : undefined}
      />
      <ConfirmDownloadDialog
        open={moHoi}
        name={name}
        code={code}
        sizeLabel={uocTinh ? formatBytes(uocTinh.packageTotalBytes) : `~${meta.approxSizeGb} GB`}
        needMoreLabel={uocTinh ? formatBytes(uocTinh.additionalBytesRequired) : null}
        freeAfterLabel={uocTinh ? formatBytes(uocTinh.freeBytesAfter) : null}
        folder={modelRoot ?? undefined}
        license={t('MiniMax H3 model license')}
        licenseRequired={canLicense}
        licenseUrls={licensePromptPkg === pkg ? licenseUrls : undefined}
        warning={uocTinh?.warning ? t('Low disk space: after this pack the drive would drop below the 400 GB safety margin. You can still continue.') : null}
        onConfirm={xacNhan}
        onClose={dong}
      />
    </>
  );
}

export function ModelPanel() {
  return (
    <div className="flex flex-col gap-3">
      <PackageCard pkg="fl2va" />
      <PackageCard pkg="ref2va" />
    </div>
  );
}
