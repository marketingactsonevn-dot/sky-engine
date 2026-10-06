/**
 * HÀNG CHỜ NHIỀU LƯỢT — UI (HM-AI-16 — quyết định 32f). «Tối xếp 5–10 cảnh, sáng có đủ
 * clip để dựng.»
 *
 * BA MẢNH, BA CHỖ ĐỨNG (one primary action per surface):
 *   · `NutThemHangCho` — nút ICON phụ đứng CẠNH nút TẠO VIDEO ở chân ghim cột Create. Không thêm
 *     một hàng mới vào chân ghim (chân ấy được đo từng px — xem đầu `CreateAction.tsx`), không
 *     phải nút primary thứ hai. Đang sinh vẫn bấm được: xếp cảnh kế trong lúc cảnh này chạy
 *     chính là giá trị của hàng chờ.
 *   · `DaiHangCho` — ruột nấc «Hàng đợi» của dải đáy: nút Chạy/Tạm dừng + đếm theo trạng thái.
 *   · `HangChoPanel` — ruột ngăn mở rộng của nấc ấy: danh sách mục theo ĐÚNG thứ tự sổ Rust, mỗi
 *     hàng một bộ nút icon theo trạng thái (lên/xuống · nối cảnh · huỷ · thử lại · xoá · mở file).
 *
 * Mọi hành động đi qua `services/hangChoService.ts` → Rust; component không tự sửa sổ. Ngoài vỏ
 * Tauri: mọi nút mờ kèm lý do nhìn thấy được (không nút giả).
 */
import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  FolderOpen,
  Link2,
  ListPlus,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Chip, IconButton, ListRow } from '../../components/ui';
import type { ChipTone } from '../../components/ui/Chip';
import { useT, type TFunction } from '../../lib/i18n';
import type { MiniMaxQueue, MiniMaxQueueItem, MiniMaxQueueState } from '../host';
import { isTauri } from '../host';
import { H3_CAPABILITIES } from '../core/capabilities';
import { baoToastHost } from '../hostShell';
import { openOutput } from '../services/generateService';
import {
  chayHangCho,
  doiChoMucHangCho,
  huyMucHangCho,
  lyDoCanhNoi,
  mucDaKetThuc,
  themVaoHangCho,
  thuLaiMucHangCho,
  xoaMucHangCho,
  type KetQuaHangCho,
} from '../services/hangChoService';
import { useStore } from '../store/useStore';

/** Mã lỗi của sổ/lệnh hàng chờ → MỘT câu. Mã engine khác chở nguyên văn (đã có ở tooltip). */
export function cauLoiHangCho(ma: string, t: TFunction): string {
  switch (ma) {
    case 'NOT_DESKTOP':
      return t('The queue runs in the desktop app.');
    case 'INTERRUPTED':
      return t('The app was closed during this run — the partial video was not kept.');
    case 'OUTCOME_LOST':
      return t('This run ended without a result.');
    case 'PARENT_FAILED':
    case 'BAD_CHAIN':
      return t('The scene it continues from did not finish — nothing to continue from.');
    case 'PARENT_MISSING':
      return t('The scene it continues from is no longer in the queue.');
    case 'EXTRACT_FAILED':
      return t('Could not read the last frame of the scene it continues from.');
    case 'QUEUE_FULL':
      return t('The queue is full — remove finished items first.');
    case 'CHAIN_SIZE_MISMATCH':
      return t('A continued scene must keep the size of the scene before it.');
    case 'QUEUE_HAS_DEPENDENTS':
      return t('Other scenes continue from this one — remove them first.');
    case 'BUSY':
      return t('Cancel this run first, then remove it.');
    case 'CANCELLED':
      return t('Cancelled');
    default:
      return ma;
  }
}

const TONE: Record<MiniMaxQueueState, ChipTone> = {
  pending: 'neutral',
  running: 'blue',
  done: 'green',
  failed: 'red',
  cancelled: 'neutral',
  interrupted: 'amber',
};

function nhanTrangThai(s: MiniMaxQueueState, t: TFunction): string {
  switch (s) {
    case 'pending':
      return t('Waiting');
    case 'running':
      return t('Running now');
    case 'done':
      return t('Done');
    case 'failed':
      return t('Run failed');
    case 'cancelled':
      return t('Cancelled');
    case 'interrupted':
      return t('Interrupted run');
  }
}

/** Đếm theo trạng thái — một chỗ dựng cho chip đếm của dải và dòng tóm tắt. */
export function demHangCho(q: MiniMaxQueue | null): { cho: number; chay: number; xong: number; hong: number } {
  const d = { cho: 0, chay: 0, xong: 0, hong: 0 };
  for (const m of q?.items ?? []) {
    if (m.state === 'pending') d.cho += 1;
    else if (m.state === 'running') d.chay += 1;
    else if (m.state === 'done') d.xong += 1;
    else d.hong += 1;
  }
  return d;
}

/* ══ NÚT «THÊM VÀO HÀNG CHỜ» — cạnh nút TẠO VIDEO ═════════════════════════════════════════ */

/**
 * `lyDoKhoa` = câu vì sao bản nháp chưa gửi được (validation / gói model) — cùng luật với nút Tạo,
 * câu ấy đã hiện dưới chân ghim nên ở đây chỉ vào `title`. KHÔNG khoá theo «đang sinh».
 */
export function NutThemHangCho({ lyDoKhoa }: { lyDoKhoa: string | null }) {
  const t = useT();
  const [loi, setLoi] = React.useState<string | null>(null);
  const [dangGui, setDangGui] = React.useState(false);
  const desktop = isTauri();
  const lyDo = !desktop ? t('The queue runs in the desktop app.') : lyDoKhoa;
  const nhan = t('Add to queue');
  return (
    <IconButton
      variant="secondary"
      size="lg"
      data-minimax-them-hang-cho=""
      aria-label={nhan}
      title={
        loi ?? lyDo ?? t('Add this prompt to the queue — runs one after another, even overnight.')
      }
      disabled={lyDo !== null || dangGui}
      className={loi !== null ? 'text-danger' : undefined}
      onClick={() => {
        if (lyDo !== null || dangGui) return;
        setDangGui(true);
        void themVaoHangCho(null).then((ma: KetQuaHangCho) => {
          setDangGui(false);
          setLoi(ma === null ? null : cauLoiHangCho(ma, t));
          if (ma === null) {
            baoToastHost('ok', t('Added to the queue — {n} waiting.', { n: demHangCho(useStore.getState().hangCho).cho }));
          }
        });
      }}
    >
      <ListPlus />
    </IconButton>
  );
}

/* ══ DẢI ĐÁY — nấc «Hàng đợi» ═════════════════════════════════════════════════════════════ */

export function DaiHangCho({ gon }: { gon: boolean }) {
  const t = useT();
  const q = useStore((s) => s.hangCho);
  const desktop = isTauri();
  const d = demHangCho(q);
  const chay = q?.running === true;
  const [loi, setLoi] = React.useState<string | null>(null);
  const tomTat =
    q === null || q.items.length === 0
      ? desktop
        ? t('The queue is empty — add prompts with the button next to Generate, then start the queue.')
        : t('The queue runs in the desktop app.')
      : t('{cho} waiting · {chay} running · {xong} done · {hong} not finished', d);
  return (
    <div
      data-minimax-strip-queue=""
      className={
        gon
          ? 'flex h-6 w-full items-center gap-2'
          : 'flex h-14 w-full items-center gap-3 rounded-control bg-sunken px-3'
      }
    >
      <Button
        size="sm"
        variant="secondary"
        icon={chay ? <Pause /> : <Play />}
        data-minimax-queue-run=""
        disabled={!desktop || q === null}
        title={!desktop ? t('The queue runs in the desktop app.') : undefined}
        onClick={() => {
          void chayHangCho(!chay).then((ma) => setLoi(ma === null ? null : cauLoiHangCho(ma, t)));
        }}
      >
        {chay ? t('Pause the queue') : t('Start the queue')}
      </Button>
      <span className={`min-w-0 flex-1 truncate text-caption ${loi !== null ? 'text-danger' : 'text-ink-soft'}`}>
        {loi ?? tomTat}
      </span>
    </div>
  );
}

/* ══ NGĂN MỞ RỘNG — danh sách mục ═════════════════════════════════════════════════════════ */

function HangMuc({ muc, stt, sttCha, chaDangCho }: {
  muc: MiniMaxQueueItem;
  stt: number;
  sttCha: number | null;
  /** Mục này có phải mục CHỜ đầu/cuối trong các mục chờ — để mờ nút lên/xuống. */
  chaDangCho: { dau: boolean; cuoi: boolean };
}) {
  const t = useT();
  const [loi, setLoi] = React.useState<string | null>(null);
  const lam = (p: Promise<KetQuaHangCho>) => {
    void p.then((ma) => setLoi(ma === null ? null : cauLoiHangCho(ma, t)));
  };
  const r = muc.request;
  const giay = (r.frames / H3_CAPABILITIES.fps.value).toFixed(1);
  const phu = [
    `${r.width}×${r.height}`,
    `${giay}s`,
    sttCha !== null ? t('continues from #{n}', { n: sttCha }) : null,
    muc.errorCode !== undefined && muc.state !== 'cancelled' ? cauLoiHangCho(muc.errorCode, t) : null,
  ]
    .filter((x): x is string => x !== null)
    .join(' · ');
  const chiTiet = [muc.errorMessage, muc.outputPath, muc.seed !== undefined ? `seed ${muc.seed}` : null]
    .filter((x): x is string => x !== undefined && x !== null)
    .join(' · ');
  const lyDoNoi = lyDoCanhNoi(muc);
  const nhanNoi = t('Add the current prompt as the next scene — it starts from this scene’s real last frame.');
  return (
    <div data-minimax-queue-row={muc.state}>
      <ListRow
        tone={muc.state === 'failed' ? 'error' : muc.state === 'interrupted' ? 'warn' : 'default'}
        icon={<span className="w-6 text-center text-caption tabular-nums text-ink-soft">#{stt}</span>}
        title={<span className="block truncate text-body-md">{r.prompt}</span>}
        tooltip={chiTiet || undefined}
        subtitle={<span className={loi !== null ? 'text-danger' : undefined}>{loi ?? phu}</span>}
        trailing={
          <span className="flex shrink-0 items-center gap-1">
            <Chip size="micro" tone={TONE[muc.state]}>{nhanTrangThai(muc.state, t)}</Chip>
            {muc.state === 'pending' ? (
              <>
                <IconButton size="sm" aria-label={t('Move up')} disabled={chaDangCho.dau}
                  onClick={() => lam(doiChoMucHangCho(muc.id, true))}>
                  <ArrowUp />
                </IconButton>
                <IconButton size="sm" aria-label={t('Move down')} disabled={chaDangCho.cuoi}
                  onClick={() => lam(doiChoMucHangCho(muc.id, false))}>
                  <ArrowDown />
                </IconButton>
              </>
            ) : null}
            {muc.state === 'pending' || muc.state === 'running' || muc.state === 'done' ? (
              <IconButton size="sm" aria-label={nhanNoi} data-minimax-queue-chain=""
                disabled={lyDoNoi !== null}
                title={lyDoNoi !== null ? `${nhanNoi} — ${cauLoiHangCho(lyDoNoi, t)}` : nhanNoi}
                onClick={() => lam(themVaoHangCho(muc.id))}>
                <Link2 />
              </IconButton>
            ) : null}
            {muc.state === 'done' && muc.outputPath !== undefined ? (
              <IconButton size="sm" aria-label={t('Show in Finder')}
                onClick={() => void openOutput(muc.outputPath)}>
                <FolderOpen />
              </IconButton>
            ) : null}
            {muc.state === 'pending' || muc.state === 'running' ? (
              <IconButton size="sm" aria-label={t('Cancel this run')} data-minimax-queue-cancel=""
                disabled={muc.cancelRequested}
                onClick={() => lam(huyMucHangCho(muc.id))}>
                <X />
              </IconButton>
            ) : null}
            {muc.state === 'failed' || muc.state === 'cancelled' || muc.state === 'interrupted' ? (
              <IconButton size="sm" aria-label={t('Retry')} data-minimax-queue-retry=""
                onClick={() => lam(thuLaiMucHangCho(muc.id))}>
                <RotateCcw />
              </IconButton>
            ) : null}
            {muc.state !== 'running' ? (
              <IconButton size="sm" aria-label={t('Remove from queue')}
                onClick={() => lam(xoaMucHangCho(muc.id))}>
                <Trash2 />
              </IconButton>
            ) : null}
          </span>
        }
      />
    </div>
  );
}

export function HangChoPanel() {
  const t = useT();
  const q = useStore((s) => s.hangCho);
  const items = q?.items ?? [];
  if (items.length === 0) {
    return (
      <div className="p-4 text-caption text-ink-soft">
        {isTauri()
          ? t('The queue is empty — add prompts with the button next to Generate, then start the queue.')
          : t('The queue runs in the desktop app.')}
      </div>
    );
  }
  const cho = items.filter((m) => m.state === 'pending').map((m) => m.id);
  return (
    <div data-minimax-queue-list="" className="flex flex-col gap-2 p-1">
      <DaiHangCho gon={false} />
      {items.map((m, i) => {
        const iCha = m.chainFrom !== undefined ? items.findIndex((x) => x.id === m.chainFrom) : -1;
        return (
          <HangMuc
            key={m.id}
            muc={m}
            stt={i + 1}
            sttCha={iCha >= 0 ? iCha + 1 : null}
            chaDangCho={{ dau: cho[0] === m.id, cuoi: cho[cho.length - 1] === m.id }}
          />
        );
      })}
      {items.some((m) => !mucDaKetThuc(m)) ? null : (
        <div className="px-1 text-caption text-ink-soft">{t('Every item has finished.')}</div>
      )}
    </div>
  );
}
