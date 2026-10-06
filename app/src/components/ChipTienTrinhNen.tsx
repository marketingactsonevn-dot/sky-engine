/**
 * CHIP TIẾN TRÌNH NỀN trên header — «việc còn chạy sau khi panel đã đóng» (WM-02, 10/09; nhiều
 * việc cùng lúc từ HM-AI-02 + HM-KT-26).
 *
 * Vẽ ở `<Header>` vì đó là thứ duy nhất CẢ BỐN workspace cùng mount (cùng lý do với
 * `UpdateBanner`/`SuCoBanner`): Boss bấm Clean rồi nhảy sang Retouch vẫn thấy máy đang ghi file,
 * MiniMax render 15 phút mà đang đứng ở Fast Cut vẫn thấy phần trăm. Đọc `lib/tienTrinhNen.ts`;
 * không biết gì về watermark, MiniMax hay model — nhãn đã được người ghi dịch sẵn, hành động
 * `moLai` đã được người ghi đóng gói.
 *
 * HÌNH DẠNG: mỗi việc MỘT chip `micro` (cùng cỡ chip phiên bản cạnh wordmark) — spinner + nhãn khi
 * đang chạy, dấu ✓/✗ + nhãn khi xong; một thanh tiến độ MỎNG chỉ khi nguồn có phần trăm thật.
 * Tối đa `TOI_DA` chip (một khi thanh hẹp); phần còn lại gộp vào chip «+N», bấm mở danh sách đủ.
 * Nhãn cắt ở `max-w-40` (cùng trần với chip lỗi xuất cạnh đó) — bề ngang header là tài nguyên
 * khan hiếm đã từng đẩy nút XUẤT ra khỏi cửa sổ (`LUAT-GIAO-DIEN.md` §B4). Số việc đang hiện (`useSoViecNenHien`)
 * nằm trong khoá đo tràn của Header, nên thêm chip là thanh đo lại và tự gom khi thiếu chỗ — đo
 * 24/09 ở 1 024 px, ba việc, cả bốn workspace: một chip + «+2», nút XUẤT/RENDER vẫn trong cửa sổ.
 *
 * BẤM CHIP = ĐỔI WORKSPACE QUA CỬA CÓ CANH rồi mới `moLai`. Cửa ấy là `switchWorkspace` của vỏ
 * app (qua prop `doiWorkspace` của Header): nó từ chối khi Fast Cut đang render hay Download đang
 * tải, vì đổi workspace lúc đó là unmount — tức GIẾT lô đang ghi. Cửa từ chối (toast đã nói lý do)
 * thì `moLai` KHÔNG chạy. Bản đầu (WM-02) gọi thẳng `setWorkspace` trong `moLai`, đi vòng qua cửa canh.
 *
 * `aria-live="polite"` CÓ GIỚI HẠN (brief §3.8): vùng live chỉ chứa NHÃN — đổi theo pha/số clip,
 * vài lần một lô — còn phần trăm chỉ vào thanh + `title`, không vào chữ, để trình đọc màn hình
 * không đọc «12 %… 13 %… 14 %» suốt ba phút.
 *
 * «CÓ VẺ ĐỨNG» (HM-AI-10 + HM-KT-09). Rust báo một việc im lâu hơn ngưỡng của pha nó đang
 * chạy (`giamsat.rs` → `lib/canhTreo.ts` → `tt.canh`) thì chip đổi sang `amber` + tam giác, nhãn
 * đổi thành «Có vẻ đứng»/«Có thể đã treo» (nhãn đổi vài lần một lượt — ĐÁNG được vùng live đọc).
 * Bấm chip lúc ấy KHÔNG nhảy workspace mà mở một ô hỏi: câu nói đã im bao lâu, và ba lựa chọn —
 * «Huỷ việc» (đúng lệnh huỷ sẵn có của nguồn, `tt.huy`), «Vẫn chạy bình thường» (hoãn lời báo cho
 * đợt im này — `hoanCanh`), «Mở» (đường bấm chip thường). App KHÔNG BAO GIỜ tự huỷ (quyết định 32c).
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, Check, Loader2, Square, X } from 'lucide-react';

import {
  danhSachNen,
  locTheoWorkspace,
  onDanhSachNen,
  type TienTrinhNen,
  type WorkspaceNen,
} from '../lib/tienTrinhNen';
import { hoanCanh } from '../lib/canhTreo';
import { useT } from '../lib/i18n';
import { Button, Chip, PopoverAnchor, ProgressBar } from './ui';
import { cn } from './ui/cn';

/** Số chip tối đa trước chip «+N» — hai ở thanh rộng, một khi Header đã gom. */
const TOI_DA = { rong: 2, hep: 1 } as const;

function toneCua(tt: TienTrinhNen): 'blue' | 'amber' | 'green' | 'red' | 'neutral' {
  if (tt.pha === 'chay') return tt.canh ? 'amber' : 'blue';
  if (tt.ketCuc === 'loi') return 'red';
  if (tt.ketCuc === 'dung') return 'neutral';
  return 'green';
}

function GlyphCua({ tt }: { tt: TienTrinhNen }) {
  if (tt.pha === 'chay' && tt.canh) return <AlertTriangle className="size-3" aria-hidden />;
  if (tt.pha === 'chay') return <Loader2 className="size-3 animate-spin" aria-hidden />;
  if (tt.ketCuc === 'loi') return <X className="size-3" aria-hidden />;
  if (tt.ketCuc === 'dung') return <Square className="size-2.5 fill-current" aria-hidden />;
  return <Check className="size-3" aria-hidden />;
}

export interface ChipTienTrinhNenProps {
  /** Workspace đang đứng — việc `anTrongWorkspace` của chính nó không vẽ (panel đã hiện ở đó). */
  workspace?: WorkspaceNen;
  /**
   * Cửa đổi workspace CÓ CANH của vỏ app. Trả `true` khi sau cú gọi đã đứng ở `w` (kể cả vì vốn
   * đã đứng ở đó); `false` khi cửa từ chối. Vắng ⇒ việc có `workspace` khác chỗ đang đứng không
   * mở lại được từ chip (chip vẫn hiện, chỉ không bấm được).
   */
  doiWorkspace?: (w: WorkspaceNen) => boolean;
  /** Header đang gom (thanh hẹp) ⇒ chỉ một chip + «+N». */
  hep?: boolean;
}

/**
 * Việc này bấm được không. Hai việc một cú bấm có thể làm: ĐỔI WORKSPACE (cần có cửa, và phải
 * đang đứng ở workspace khác) và `moLai`. Không làm được việc nào thì chip không phải nút — một
 * nút bấm vào không có gì xảy ra là thứ dạy người dùng thôi tin cả thanh.
 */
function bamDuoc(tt: TienTrinhNen, workspace: WorkspaceNen | undefined, coCua: boolean): boolean {
  const phaiDoi = tt.workspace !== undefined && tt.workspace !== workspace;
  if (phaiDoi && !coCua) return false;
  return phaiDoi || tt.moLai !== undefined;
}

/** Nhãn trên chip: việc bị cảnh báo thì nói CẢNH BÁO (tên việc vào `title` và ô hỏi). */
function nhanChip(tt: TienTrinhNen, t: ReturnType<typeof useT>): string {
  if (!tt.canh) return tt.nhan;
  return tt.canh.muc === 'nang' ? t('May have stalled') : t('Seems stuck');
}

/** Số phút đã im, làm tròn LÊN (Rust phát đúng lúc qua ngưỡng — «hơn 7 phút», không «6 phút»). */
function phutIm(giay: number): number {
  return Math.max(1, Math.ceil(giay / 60));
}

function MatChip({ tt }: { tt: TienTrinhNen }) {
  const t = useT();
  return (
    <Chip size="micro" tone={toneCua(tt)} className="gap-1">
      <GlyphCua tt={tt} />
      <span className="block max-w-40 truncate">{nhanChip(tt, t)}</span>
    </Chip>
  );
}

/**
 * Ô HỎI của một việc «có vẻ đứng». Ba nút, không nút nào tự bấm: Huỷ chỉ khi nguồn có lệnh huỷ
 * (`tt.huy`), Mở chỉ khi chip bấm được như thường. «Vẫn chạy bình thường» luôn có.
 */
function OHoiCanh({ tt, moDuoc, onMo, onXong }: { tt: TienTrinhNen; moDuoc: boolean; onMo: () => void; onXong: () => void }) {
  const t = useT();
  const canh = tt.canh;
  if (!canh) return null;
  return (
    <div className="flex flex-col gap-2" data-o-hoi-canh={tt.khoa}>
      <p className="text-body-md text-ink">{tt.nhan}</p>
      <p className="text-body text-ink-soft">
        {t('No new progress for over {n} min. This step normally goes quiet for up to {m} min.', {
          n: phutIm(canh.imGiay),
          m: phutIm(canh.nghiGiay),
        })}
      </p>
      <p className="text-caption text-ink-soft">{t('The app never stops a task by itself — you decide.')}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" data-canh-hoan onClick={() => { onXong(); void hoanCanh(canh); }}>
          {t('Still running fine')}
        </Button>
        {moDuoc ? (
          <Button size="sm" variant="ghost" data-canh-mo onClick={() => { onXong(); onMo(); }}>
            {t('Open')}
          </Button>
        ) : null}
        {tt.huy ? (
          <Button size="sm" variant="danger" data-canh-huy onClick={() => { onXong(); tt.huy?.(); }}>
            {t('Cancel task')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * SỐ VIỆC ĐANG VẼ trên header (kẹp `tran`) — cho khoá đo tràn của `Header`. Một số NGUYÊN THUỶ:
 * phần trăm chạy thì người gọi KHÔNG vẽ lại (`useSyncExternalStore` so bằng `Object.is`), chỉ lúc
 * một việc mọc ra/biến mất. CÙNG hàm lọc với chip bên dưới, nên hai con số không thể lệch nhau.
 */
export function useSoViecNenHien(workspace?: WorkspaceNen, tran = 3): number {
  const doc = () => Math.min(tran, locTheoWorkspace(danhSachNen(), workspace).length);
  return useSyncExternalStore(onDanhSachNen, doc, doc);
}

export function ChipTienTrinhNen({ workspace, doiWorkspace, hep = false }: ChipTienTrinhNenProps) {
  const t = useT();
  const ds = useSyncExternalStore(onDanhSachNen, danhSachNen, danhSachNen);
  const [moDs, setMoDs] = useState(false);
  const dongDs = useCallback(() => setMoDs(false), []);
  /** Ô hỏi «có vẻ đứng» đang mở của ô nào (một lúc một ô). */
  const [moCanh, setMoCanh] = useState<string | null>(null);
  const dongCanh = useCallback(() => setMoCanh(null), []);

  const hien = locTheoWorkspace(ds, workspace);
  const toiDa = hep ? TOI_DA.hep : TOI_DA.rong;
  const dau = hien.slice(0, toiDa);
  const conLai = hien.length - dau.length;
  /* Danh sách tự đóng khi không còn gì để gộp — không thì cờ `moDs` nằm lại và lần «+N» kế tiếp
     mọc ra đã mở sẵn, không ai bấm. */
  useEffect(() => {
    if (conLai === 0) setMoDs(false);
  }, [conLai]);
  /* Ô hỏi tự đóng khi việc thôi bị cảnh báo (có tiếng lại, xong, bị huỷ) — hỏi một câu đã hết đúng
     là mời bấm Huỷ một việc đang chạy ngon. */
  const conCanh = moCanh !== null && hien.some((tt) => tt.khoa === moCanh && tt.canh);
  useEffect(() => {
    if (moCanh !== null && !conCanh) setMoCanh(null);
  }, [moCanh, conCanh]);

  const moViec = (tt: TienTrinhNen): void => {
    setMoDs(false);
    if (tt.workspace && tt.workspace !== workspace) {
      if (!doiWorkspace || !doiWorkspace(tt.workspace)) return; // cửa từ chối — không mở gì
    }
    tt.moLai?.();
  };

  /* Vùng live tồn tại NGAY CẢ khi rỗng, để lần chip xuất hiện đầu tiên được đọc — một vùng
     live mọc ra cùng lúc với nội dung thì nhiều trình đọc màn hình bỏ qua. Rỗng thì không có
     node hiện hình nào: không một pixel đổi trên header của lúc thường. Vùng live chỉ bọc CÁC
     CHIP; nút «+N» và danh sách bật ra của nó đứng NGOÀI — danh sách là nội dung để bấm, không
     phải tin để đọc to mỗi lần một nhãn trong đó đổi. */
  return (
    <span
      className={cn('flex shrink-0 items-center gap-1.5', hien.length === 0 && 'hidden')}
      data-so-viec-nen={hien.length}
    >
      <span aria-live="polite" className="flex shrink-0 items-center gap-1.5">
        {dau.map((tt) => (
          <span key={tt.khoa} className="flex shrink-0 items-center gap-1.5" data-tien-trinh-nen={tt.loai} data-khoa={tt.khoa} data-pha={tt.pha} data-canh={tt.canh?.muc}>
            {tt.canh ? (
              <PopoverAnchor
                onDismiss={dongCanh}
                rong="md"
                popover={moCanh === tt.khoa ? (
                  <OHoiCanh tt={tt} moDuoc={bamDuoc(tt, workspace, !!doiWorkspace)} onMo={() => moViec(tt)} onXong={dongCanh} />
                ) : null}
              >
                <button
                  type="button"
                  onClick={() => setMoCanh((k) => (k === tt.khoa ? null : tt.khoa))}
                  aria-expanded={moCanh === tt.khoa}
                  title={`${nhanChip(tt, t)} — ${tt.nhan}`}
                  className="shrink-0 rounded-full"
                >
                  <MatChip tt={tt} />
                </button>
              </PopoverAnchor>
            ) : bamDuoc(tt, workspace, !!doiWorkspace) ? (
              <button
                type="button"
                onClick={() => moViec(tt)}
                title={tt.chiTiet ?? tt.nhan}
                className="shrink-0 rounded-full"
              >
                <MatChip tt={tt} />
              </button>
            ) : (
              <span className="shrink-0" title={tt.chiTiet ?? tt.nhan}>
                <MatChip tt={tt} />
              </span>
            )}
            {tt.pha === 'chay' && tt.phanTram !== null ? (
              <ProgressBar size="sm" className="w-10" value={tt.phanTram} aria-label={tt.nhan} />
            ) : null}
          </span>
        ))}
      </span>
      {conLai > 0 ? (
        <PopoverAnchor
          onDismiss={dongDs}
          popover={moDs ? (
            <div className="flex flex-col gap-1" data-ds-viec-nen>
              <p className="px-1 text-caption text-ink-soft">
                {t('{n} background tasks', { n: hien.length })}
              </p>
              {hien.map((tt) => {
                const duoc = bamDuoc(tt, workspace, !!doiWorkspace);
                return (
                  <button
                    key={tt.khoa}
                    type="button"
                    disabled={!duoc}
                    onClick={() => moViec(tt)}
                    title={tt.chiTiet ?? tt.nhan}
                    data-dong-viec-nen={tt.khoa}
                    className="flex min-w-0 flex-col gap-1 rounded-control px-1 py-1 text-left hover:bg-sunken disabled:hover:bg-transparent"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-body text-ink">
                      {/* Dòng trong danh sách không mang nền tone như chip — màu đi vào ký hiệu. */}
                      <span className={cn('flex shrink-0', tt.pha === 'xong' && tt.ketCuc === 'loi' ? 'text-danger-ink' : tt.canh ? 'text-warn-ink' : 'text-ink-soft')}>
                        <GlyphCua tt={tt} />
                      </span>
                      <span className="min-w-0 truncate">{tt.canh ? `${nhanChip(tt, t)} · ${tt.nhan}` : tt.nhan}</span>
                    </span>
                    {tt.pha === 'chay' && tt.phanTram !== null ? (
                      <ProgressBar size="sm" value={tt.phanTram} aria-label={tt.nhan} />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        >
          <button
            type="button"
            onClick={() => setMoDs((x) => !x)}
            aria-expanded={moDs}
            aria-label={t('Show all {n} background tasks', { n: hien.length })}
            title={t('Show all {n} background tasks', { n: hien.length })}
            className="shrink-0 rounded-full"
            data-them-viec-nen={conLai}
          >
            <Chip size="micro" tone="neutral">+{conLai}</Chip>
          </button>
        </PopoverAnchor>
      ) : null}
    </span>
  );
}
