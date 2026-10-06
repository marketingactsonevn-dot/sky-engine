/**
 * CỤM NÚT BÊN PHẢI HEADER KHI ĐANG Ở WORKSPACE CUT.
 *
 * Header chung (`src/components/Header.tsx`) giữ logo/wordmark/toggle workspace; cụm nút này đi vào
 * ổ `actions` của nó. Thanh cố ý ít nút: nạp nguồn, nhập CSV, cắt… sống ở đúng chỗ của chúng
 * (thanh pipeline trong thân `CutWorkspace`, timeline, hộp render). Cụm gồm:
 *
 *   • Undo/Redo ở đầu cụm — cùng vị trí, cùng hình dạng với hai nút ấy bên Retouch, gọi
 *     `undo`/`redo` của store Cut. Đổi workspace mà cặp nút lịch sử biến mất là app «giật».
 *   • Nút History ngay sau Undo/Redo mở `CutHistoryPanel` — bảng lịch sử
 *     nhảy tới được, cùng hình với bảng bên Retouch. Cờ mở/đóng nằm trong store Cut
 *     (`isHistoryOpen`) chứ không phải state cục bộ, vì phím H sống trong `useKeyboardShortcuts`
 *     (mount ở CutWorkspace) và bảng phím ấy gọi thẳng store, không đi qua props.
 *   • Ba nút cách-nhìn (Control Center · VI/EN · sáng/tối) đến từ host qua prop `viewControls`,
 *     đứng đúng chỗ của chúng bên Retouch.
 *   • Thông báo đi qua `notify()` (toast host).
 *   • Cụm render (STOP · START_RENDER + số clip) sát mép phải sau một vạch ngăn — cùng luật với
 *     cụm «đưa ảnh ra khỏi app» của Retouch: hành động cuối cùng của phiên làm việc nằm ở chỗ mắt
 *     tìm nó.
 *   • MỞ / LƯU DỰ ÁN (`services/projectFile.ts`) — hai nút sau cụm lịch sử, TRƯỚC ba nút
 *     cách-nhìn: cùng chỗ Retouch đặt việc mở/lưu của nó. Nút MỞ khi đang có clip trên track thì HỎI LẠI
 *     bằng `ConfirmPopover` (cùng luật với nút xoá dự án): mở là THAY dự án đang mở. ⌘O/⌘S ở
 *     `hooks/useKeyboardShortcuts.ts`.
 *   • HEADER HẸP — `useHeaderHep()` bật thì mở/lưu dự án + thư-mục-ra đi vào
 *     menu «…» CÙNG ba nút cách-nhìn (qua `MucGomContext`, `<HeaderViewControls>` vẽ đúng một nút
 *     «…»). Ở lại thanh: Undo/Redo/Lịch sử (bấm liên tục, có popover), nút xoá dự án (popover
 *     hỏi lại — popover trong popover là chỗ hỏng), DỪNG và nút chính. Mỗi hành động là MỘT dữ
 *     liệu `MucHeader` vẽ ra hai hình dạng — cùng luật với cụm Retouch (`HeaderOverflow.tsx`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mod, modShift } from '../../lib/platform';
import type { ReactNode } from 'react';
import {
  Download,
  FolderInput,
  FolderOutput,
  History,
  LayoutTemplate,
  Redo2,
  Save,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { CutHistoryPanel } from './CutHistoryPanel';
import { HopMauDung } from './HopMauDung';
import { engine } from '../engine';
import {
  cancelActiveBatch,
  countExportUnits,
  isBatchRunning,
  onBatchRunningChange,
  selectOutputFolder,
} from '../services/mediaExportService';
import { useRenderBlockedReason } from '../hooks/useRenderBlockedReason';
import { openProject, registerOpenProjectRequest, saveProject } from '../services/projectFile';
import { notify } from '../host';
import { getLang, translate, useT } from '../../lib/i18n';
import { Button, Chip, ConfirmPopover, Divider, IconButton, PopoverAnchor } from './ui';
import {
  HeaderOverflow,
  MucGomContext,
  NutMuc,
  useHeaderHep,
  type MucGom,
  type MucHeader,
} from '../../components/HeaderOverflow';

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return translate(getLang(), 'unknown error');
}

export interface CutHeaderActionsProps {
  /** `<HeaderViewControls/>` của host — Control Center · ngôn ngữ · sáng/tối. */
  viewControls?: ReactNode;
}

export function CutHeaderActions({ viewControls }: CutHeaderActionsProps) {
  const t = useT();
  /**
   * One subscription per field, not `const {…} = useStore()`. The destructured form subscribes to
   * the whole store, so every `setCurrentTime` — four a second during playback, 60-120 a second
   * during a drag — re-rendered this bar along with everything else in it.
   */
  const videoName = useStore((s) => s.videoName);
  const segments = useStore((s) => s.segments);
  const outputDir = useStore((s) => s.cutSettings.outputDir);
  const renderPhase = useStore((s) => s.renderPhase);
  const canUndo = useStore((s) => s.undoStack.length > 0);
  const canRedo = useStore((s) => s.redoStack.length > 0);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const historyOpen = useStore((s) => s.isHistoryOpen);
  const setIsHistoryOpen = useStore((s) => s.setIsHistoryOpen);
  const setOutputDir = useStore((s) => s.setOutputDir);
  const setIsBulkRenderOpen = useStore((s) => s.setIsBulkRenderOpen);
  const clearAll = useStore((s) => s.clearAll);

  // Section headers and the source bar are never written, so they must not inflate the count on the
  // button that offers to write files.
  const retainedCount = useMemo(
    () => countExportUnits(segments),
    [segments],
  );
  const hasProject = videoName !== '' || segments.length > 0;
  const rendering = renderPhase === 'preparing' || renderPhase === 'running';

  /**
   * Whether a batch is really running FFmpeg right now, as opposed to what the store's phase says.
   * `renderPhase` is UI bookkeeping, while `isBatchRunning` is the module-level handle that can
   * actually kill the processes. Subscribed to rather than derived, so the STOP beside START_RENDER
   * is offered exactly when there is something to stop — including when the render dialog has been
   * closed and the batch is still writing.
   */
  const [batchRunning, setBatchRunning] = useState(isBatchRunning);
  useEffect(() => onBatchRunningChange(setBatchRunning), []);

  const [clearAsk, setClearAsk] = useState(false);
  /* MẪU DỰNG (HM-AI-25/HM-FC-26): hộp mount THEO ĐIỀU KIỆN như bảng lịch sử — đóng là gỡ hẳn. */
  const [moMau, setMoMau] = useState(false);
  const closeClearAsk = useCallback(() => setClearAsk(false), []);

  /* ── MỞ / LƯU DỰ ÁN (15/08, `services/projectFile.ts`) ──────────────────────────────────────
   * Mở là THAY dự án đang mở, nên khi đã có clip trên track thì nút chỉ MỞ hộp hỏi (cùng luật với
   * nút xoá dự án bên dưới, tiêu điểm ở Huỷ); track trống thì mở thẳng. ⌘O từ bảng phím đi qua
   * `requestOpenProject` → handler đăng ký ở đây, để phím và nút cùng một luật hỏi lại. `hasProject`
   * đọc lúc bấm qua `getState()` chứ không đóng vào closure — handler đăng ký một lần cho cả đời
   * component. */
  const [openAsk, setOpenAsk] = useState(false);
  const closeOpenAsk = useCallback(() => setOpenAsk(false), []);
  const handleOpenRequest = useCallback(() => {
    if (useStore.getState().segments.length > 0) setOpenAsk(true);
    else void openProject();
  }, []);
  useEffect(() => registerOpenProjectRequest(handleOpenRequest), [handleOpenRequest]);

  /* ── BẢNG LỊCH SỬ (15/08) — cùng khuôn với Header.tsx của Retouch ────────────────────────────
   * Bấm RA NGOÀI thì đóng. Nghe ở giai đoạn CAPTURE trên `pointerdown`: các cử chỉ kéo trên
   * timeline `stopPropagation` ở pha bubble, nên nghe ở pha bubble là bảng kẹt mở mãi sau khi người
   * dùng đã quay lại kéo clip. Chỉ đăng ký khi bảng đang mở. */
  const toggleHistory = useCallback(
    () => setIsHistoryOpen(!useStore.getState().isHistoryOpen),
    [setIsHistoryOpen],
  );
  const closeHistory = useCallback(() => setIsHistoryOpen(false), [setIsHistoryOpen]);
  const historyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!historyOpen) return;
    const onDown = (event: PointerEvent) => {
      const node = historyRef.current;
      if (node && event.target instanceof Node && !node.contains(event.target)) {
        setIsHistoryOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [historyOpen, setIsHistoryOpen]);

  /** Why the render button is off, in the order the operator has to fix them. `null` means go. */
  const renderBlockedReason = useRenderBlockedReason();

  const hep = useHeaderHep();

  /**
   * The RENDER step. The render dialog already resolves and displays exactly what would be written,
   * so it is the honest place to review the list as well as to run it.
   */
  const openRenderDialog = useCallback(() => setIsBulkRenderOpen(true), [setIsBulkRenderOpen]);

  /**
   * Picks the folder FFmpeg writes into. Offered here as well as in the Control Center so a disabled
   * render button is never a dead end: the one thing it most often needs is one click away.
   */
  const handleChooseOutputFolder = async () => {
    try {
      const choice = await selectOutputFolder();
      if (choice.status === 'selected') {
        setOutputDir(choice.path);
        notify('info', t('Output folder: {folder}', { folder: choice.path }));
      } else if (choice.status === 'unsupported') {
        notify('error', choice.reason);
      }
    } catch (error) {
      notify('error', t('Could not open the folder picker: {error}', { error: describeError(error) }));
    }
  };

  /* ── BA HÀNH ĐỘNG PHỤ, DẠNG DỮ LIỆU — nút tròn khi rộng, dòng menu khi hẹp ─────────────────
     `variant: 'ghost'` cho mở/lưu là ĐÚNG mặc định của `IconButton` mà JSX cũ dựa vào — DOM bản
     rộng không đổi một thuộc tính nào, gate tra nút bằng `aria-label` vẫn thấy y cũ. */
  const mucMo: MucHeader = {
    key: 'mo-du-an',
    icon: <FolderInput />,
    label: t('Open project'),
    title: t('Open a Fast Cut project ({key})', { key: mod('O') }),
    onClick: handleOpenRequest,
    variant: 'ghost',
    active: openAsk,
  };
  const mucLuu: MucHeader = {
    key: 'luu-du-an',
    icon: <Save />,
    label: t('Save project'),
    title: t('Save the project to a .fastcut.json file ({key})', { key: mod('S') }),
    onClick: () => void saveProject(),
    variant: 'ghost',
    disabled: !hasProject,
  };
  /* MẪU DỰNG — ngay sau LƯU: cùng họ việc «dự án ↔ file», và mẫu LÀ một file dự án có ô. */
  const mucMau: MucHeader = {
    key: 'mau-dung',
    icon: <LayoutTemplate />,
    label: t('Project templates'),
    title: t('Templates - make a project from a saved recap, or save this one as a template'),
    onClick: () => setMoMau(true),
    variant: 'ghost',
    active: moMau,
  };
  /* Only shown where the shell can actually open a folder picker.
     Hình FolderOutput thay FolderOpen (15/08): đối hình với FolderInput của nút MỞ DỰ ÁN ở
     trên — tiêu đề, màu cảnh báo và hành vi giữ nguyên. */
  const mucThuMucRa: MucHeader | null = engine.capabilities.canChooseOutputDir
    ? {
        key: 'thu-muc-ra',
        icon: <FolderOutput className={outputDir ? '' : 'text-warn-ink'} />,
        label: t('Choose output folder'),
        title: outputDir
          ? t('Output folder: {folder} - click to change', { folder: outputDir })
          : t('Choose the folder the clips are written into'),
        onClick: () => void handleChooseOutputFolder(),
        variant: 'secondary',
        className: outputDir ? '' : 'border-warn-line bg-warn-tint hover:bg-warn-tint',
      }
    : null;
  const gom: MucGom = { truoc: [mucMo, mucLuu, mucMau], sau: mucThuMucRa ? [mucThuMucRa] : [] };

  /* Hộp hỏi lại của nút MỞ — một node, neo vào nút tròn khi rộng, neo vào cụm «…» khi hẹp. */
  const hopHoiMo = openAsk ? (
    <ConfirmPopover
      title={t('Replace the current project?')}
      detail={t('The clips on the timeline are replaced by the project you open. Save first if you want to keep them.')}
      confirmLabel={t('Open project')}
      cancelLabel={t('Cancel')}
      onCancel={closeOpenAsk}
      onConfirm={() => {
        closeOpenAsk();
        void openProject();
      }}
    />
  ) : null;

  return (
    <div className="flex shrink-0 items-center gap-2">
      <IconButton aria-label={t('Undo')} title={t('Undo ({key})', { key: mod('Z') })} disabled={!canUndo} onClick={undo}>
        <Undo2 />
      </IconButton>
      <IconButton aria-label={t('Redo')} title={t('Redo ({key})', { key: modShift('Z') })} disabled={!canRedo} onClick={redo}>
        <Redo2 />
      </IconButton>

      {/* BẢNG LỊCH SỬ — đứng ngay sau Undo/Redo vì cùng một việc: đi lại trong lịch sử. Hai nút kia
          đi từng bước, nút này mở cả danh sách và nhảy thẳng. `relative z-50` trên vỏ: header và
          thân là hai khối tĩnh cạnh nhau, popover không z-index sẽ bị timeline vẽ đè lên. Mount THEO
          ĐIỀU KIỆN, không `hidden`: bảng đăng ký selector của store, đóng rồi mà vẫn đăng ký là một
          lượt render thừa cho mỗi cú kéo clip. Y nguyên khuôn Header.tsx của Retouch. */}
      <div ref={historyRef} className="relative z-50">
        <IconButton
          aria-label={t('History')}
          title={t('History ({key})', { key: 'H' })}
          onClick={toggleHistory}
          className={historyOpen ? 'border-brand-line bg-brand-tint text-brand' : undefined}
        >
          <History />
        </IconButton>
        {historyOpen ? (
          <div className="absolute right-0 top-full mt-2">
            <CutHistoryPanel onClose={closeHistory} />
          </div>
        ) : null}
      </div>

      {/* MỞ / LƯU DỰ ÁN — sau cụm lịch sử, trước ba nút cách-nhìn: chỗ Retouch đặt việc mở/lưu.
          FolderInput (đưa dự án VÀO) đối với FolderOutput (thư mục clip đi RA) ở nút thư mục xuất
          bên dưới — hai cái folder cạnh nhau phải kể được hai chuyện khác nhau bằng hình.
          HẸP: cả ba (mở · lưu · thư-mục-ra) vào «…» cùng ba nút cách-nhìn — `MucGomContext` bọc
          `viewControls`, và hộp hỏi lại của nút MỞ neo vào cụm ấy vì nút của nó đã nằm trong menu.
          Không có `viewControls` (gate mount cụm này một mình) thì tự vẽ «…» để không mất mục. */}
      {hep ? (
        <MucGomContext.Provider value={gom}>
          <PopoverAnchor className="z-50" onDismiss={closeOpenAsk} popover={hopHoiMo}>
            {viewControls ?? (
              <HeaderOverflow nhan={t('More actions')} muc={[...gom.truoc, ...gom.sau]} />
            )}
          </PopoverAnchor>
        </MucGomContext.Provider>
      ) : (
        <>
          <PopoverAnchor className="z-50" onDismiss={closeOpenAsk} popover={hopHoiMo}>
            <NutMuc muc={mucMo} />
          </PopoverAnchor>
          <NutMuc muc={mucLuu} />
          <NutMuc muc={mucMau} />

          {viewControls}

          {mucThuMucRa ? <NutMuc muc={mucThuMucRa} /> : null}
        </>
      )}

      {moMau ? <HopMauDung onDong={() => setMoMau(false)} /> : null}

      {/* XOÁ DỰ ÁN PHẢI HỎI LẠI — luật của Retouch cho nút xoá-hết ở header (03/08): hành động phá
          huỷ duy nhất trên thanh không được nổ ngay khi bấm; nút chỉ MỞ hộp hỏi, `clearAll` chạy khi
          bấm nút đỏ trong hộp, tiêu điểm mặc định ở Huỷ. Bản FastCut xoá ngay — một cú trượt chuột
          cạnh nút thư mục là mất cả cut list 34 dòng vừa soát tay. */}
      {hasProject && (
        <PopoverAnchor
          className="z-50"
          onDismiss={closeClearAsk}
          popover={
            clearAsk ? (
              <ConfirmPopover
                title={t('Clear the current project?')}
                detail={t('The source, the cut list and every add-in on the timeline are removed. Files already written stay on disk.')}
                confirmLabel={t('Clear project')}
                cancelLabel={t('Cancel')}
                onCancel={closeClearAsk}
                onConfirm={() => {
                  closeClearAsk();
                  // Đang ghi clip thì không cho xoá project dưới chân lô — cùng chốt loadSource.
                  if (isBatchRunning()) {
                    notify('warn', t('A render batch is still writing clips - stop it or let it finish before clearing the project.'));
                    return;
                  }
                  clearAll();
                }}
              />
            ) : null
          }
        >
          {/* ĐỎ Ở TRẠNG THÁI NGHỈ ĐÃ BỎ — MÓN NỢ T9b CUỐI CÙNG, TRẢ 29/08 (mũi RÁP).
              Nút này mang đúng lỗi mà mũi C đã chữa ở nút TẨY của `components/Header.tsx`: viền
              đỏ + mực đỏ NGAY KHI CHƯA CÓ GÌ SẮP BỊ XOÁ. Bấm nó chỉ MỞ HỘP HỎI LẠI, và app
              không hề đang lỗi — một màu cảnh báo dùng làm màu trang trí thì lần thật sự cần
              cảnh báo nó không còn cảnh báo được ai (LUAT-GIAO-DIEN §Đ).
              Mũi C không sửa được ở đây vì hai mũi khác đang giữ `cut/components` cùng lúc, nên
              nó ghi một dòng miễn trừ CÓ HẠN vào `NO_T9B` của `check-tokens.mjs`. Hai mũi kia đã
              buông tay, nợ trả xong, dòng miễn trừ ấy XOÁ theo — và chính gate đòi xoá: nó đỏ
              lần thứ hai với câu «miễn trừ HẾT HẠN» nếu chỗ này hết phạm mà dòng tha còn nằm đó.
              Ba bậc nay nói đúng ba việc, y hệt nút tẩy của Retouch: NGHỈ = nút phụ như mọi nút
              phụ · RÊ CHUỘT = «cái này phá huỷ» · ĐÃ MỞ HỘP HỎI LẠI = đỏ đầy, vì lúc ấy việc phá
              huỷ đang chờ đúng một cú bấm nữa. */}
          <IconButton
            onClick={() => setClearAsk(true)}
            variant="secondary"
            className={
              clearAsk
                ? 'border-danger-line bg-danger-tint text-danger'
                : 'hover:border-danger-line hover:bg-danger-tint hover:text-danger'
            }
            title={t('Clear the current project')}
            aria-label={t('Clear the current project')}
          >
            <Trash2 />
          </IconButton>
        </PopoverAnchor>
      )}

      {/* ── CỤM RENDER — sát mép phải, sau vạch ngăn, cùng luật với cụm EXPORT bên Retouch ── */}
      <Divider orientation="vertical" className="mx-1" />

      {/* A stop that is always where the start was. Shown only while a batch is genuinely running,
          so it never sits greyed out taking up room in the toolbar. */}
      {batchRunning && (
        <Button
          onClick={() => cancelActiveBatch()}
          variant="danger"
          title={t('Stop the render. Clips already written stay; the half-written one is discarded.')}
          aria-label={t('Stop the render')}
          icon={<Square className="fill-current" />}
        >
          {t('Stop')}
        </Button>
      )}

      <Button
        onClick={openRenderDialog}
        disabled={!rendering && renderBlockedReason !== null}
        variant="primary"
        title={
          rendering
            ? t('Show render progress')
            : (renderBlockedReason ?? t('Write {count} file(s) into {folder}', { count: retainedCount, folder: outputDir }))
        }
        aria-label={rendering ? t('Show render progress') : t('Start render')}
        icon={<Download />}
        trailing={
          // White on blue rather than a tinted chip: the badge sits on the one filled button in
          // the bar, and #175CD3 on #FFFFFF is the readable pairing the palette offers there.
          <Chip size="micro" shape="square" className="bg-surface px-1.5 text-mono-sm text-brand-ink">
            {retainedCount}
          </Chip>
        }
      >
        {rendering ? t('Rendering...') : t('Start render')}
      </Button>
    </div>
  );
}
