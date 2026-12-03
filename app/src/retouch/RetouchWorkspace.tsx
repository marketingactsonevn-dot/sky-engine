import { useWorkspaceCommands } from '../shell/workspaceCommands';
import React from 'react';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { Button, IconButton } from '../components/ui';
import { WorkspaceSettings } from '../shell/WorkspaceSettings';
import { OverlayControls } from '../components/OverlayControls';
import { NewDocumentDialog } from '../components/NewDocumentDialog';
import { CollageSetupDialog, FALLBACK_FIRST_SIZE } from '../components/CollageSetupDialog';
import { PhimTatToanApp } from '../components/phimtat/PhimTatToanApp';
import { Filmstrip, type ThumbSelectMode } from '../components/Filmstrip';
import { HoanSauKhungDau, NGUONG_ANH_HOAN } from '../components/HoanSauKhungDau';
import { CopyEditsDialog } from '../components/CopyEditsDialog';
import { BuoiChupBar } from '../components/BuoiChupBar';
import { BuoiChupDialog } from '../components/BuoiChupDialog';
import { AlbumScreen } from '../components/album/AlbumScreen';
import { useAlbumStore } from '../store/useAlbumStore';
import { Header, useHeaderHep, type Theme, type Workspace } from '../components/Header';
import { Rail } from '../components/Rail';
import { GridView } from '../components/GridView';
import { Shell } from '../components/Shell';
import { ToastViewport } from '../components/ToastViewport';
import type { PanelContext } from '../components/panels/Group';
import { restartEngine } from '../lib/api';
import { useShallow } from 'zustand/react/shallow';
import { selectCanRedo, selectCanUndo, startHealthWatch, useStore } from '../store/useStore';
import type { RetouchStore } from '../store/useStore';
import { makeFilmstripSelector } from '../lib/filmstripList';
import { useHealStore } from '../store/useHealStore';
import { useToolStore } from '../store/useToolStore';
import { useT } from '../lib/i18n';
import { cropSignature, hasSubjectGroupEdits, isCanvas, isCollage } from '../lib/types';
import type { LocalMaskStroke, ParamPath, ParamValue, SectionId } from '../lib/types';
import { nhomDongLoat } from '../lib/danCong';
import { AI_ERASE_GROUP, datNet, useAiEraseStrokes } from '../lib/aiErase';
import { coCuaTab, khoAnhGoc } from '../store/nhaCo';
import { chieuNet, viSaoKhungGoc as viSaoKhungGocCua } from '../lib/khungNet';
import { createAiErasePort } from './aiErasePort';
import { PresetSection } from '../components/panels/PresetSection';
import { readStrokes } from '../lib/brushStrokes';
import type { LiquifyStroke } from '../lib/brushStrokes';
import type { HealStrokeAny } from '../lib/healTools';
import { useShootImport } from './useShootImport';
import { ViewerPan } from './ViewerPan';
import { CANVAS_DISABLED_SECTIONS, PANEL_TITLE, PANELS, TabHeaderActions } from './panels';

function read(root: unknown, path: string): ParamValue | undefined {
  let node: unknown = root;
  for (const key of path.split('.')) {
    if (node == null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return node as ParamValue | undefined;
}
function exportBatchIds(selectedIds: string[], photoId: string | null): string[] {
  if (selectedIds.length) return selectedIds;
  return photoId ? [photoId] : [];
}
function selectEditorState(x: RetouchStore) {
  return {
    photos: x.photos,
    photoIds: x.photoIds,
    photoId: x.photoId,
    selectedIds: x.selectedIds,
    section: x.section,
    cropEditing: x.cropEditing,
    viewMode: x.viewMode,
    faceGeom: x.faceGeom,
    faceOverlay: x.faceOverlay,
    overlayLayers: x.overlayLayers,
    groupBypassed: x.groupBypassed,
    openGroups: x.openGroups,
    isCopyEditsOpen: x.isCopyEditsOpen,
    bgSpotPick: x.bgSpotPick,
    canUndo: selectCanUndo(x),
    canRedo: selectCanRedo(x),
    health: x.health,
    healthState: x.healthState,
    setControlCenterOpen: x.setControlCenterOpen,
    setParam: x.setParam,
    chinhDongLoat: x.chinhDongLoat,
    lechNhom: x.lechNhom,
    pushToast: x.pushToast,
    toggleTheme: x.toggleTheme,
    requestPreview: x.requestPreview,
    setViewMode: x.setViewMode,
    setOverlayLayers: x.setOverlayLayers,
    selectPhoto: x.selectPhoto,
    undo: x.undo,
    redo: x.redo,
    toggleGroupOpen: x.toggleGroupOpen,
    toggleBypass: x.toggleBypass,
    startExport: x.startExport,
    startCollage: x.startCollage,
    startBlankCanvas: x.startBlankCanvas,
    setSubject: x.setSubject,
    setSection: x.setSection,
    setFaceOverlay: x.setFaceOverlay,
    setExportOpen: x.setExportOpen,
    resetGroup: x.resetGroup,
    removePhoto: x.removePhoto,
    reloadPhoto: x.reloadPhoto,
    clearAllEdits: x.clearAllEdits,
  };
}
function NutAlbum(): React.ReactElement {
  const t = useT();
  const hep = useHeaderHep();
  const dangMo = useAlbumStore((s) => s.dangMo);
  const bam = () =>
    dangMo ? useAlbumStore.getState().dongManAlbum() : useAlbumStore.getState().moManAlbum();
  const lop = dangMo ? 'border-brand-line bg-brand-tint text-brand' : undefined;
  const title = dangMo
    ? t('Back to Retouch (Esc)')
    : t('Album — lay the kept photos of the shoot onto printable pages');
  const trongQuyen = useAlbumStore((x) => x.album !== null);
  const nutLui = dangMo ? (
    <IconButton
      variant="ghost"
      aria-label={trongQuyen ? t('All albums') : t('Back to Retouch')}
      title={trongQuyen ? t('Back to all albums (Esc)') : t('Back to Retouch (Esc)')}
      onClick={() =>
        trongQuyen
          ? useAlbumStore.getState().dongAlbum()
          : useAlbumStore.getState().dongManAlbum()
      }
    >
      <ArrowLeft />
    </IconButton>
  ) : null;

  return hep ? (
    <>
    {nutLui}
    <IconButton
      variant="secondary"
      aria-label={t('Album')}
      aria-pressed={dangMo}
      title={title}
      className={lop}
      onClick={bam}
    >
      <BookOpen />
    </IconButton>
    </>
  ) : (
    <>
    {nutLui}
    <Button
      variant="secondary"
      size="sm"
      icon={<BookOpen />}
      aria-pressed={dangMo}
      title={title}
      className={lop}
      onClick={bam}
    >
      {t('Album')}
    </Button>
    </>
  );
}
/** Keep transient dialogs, AI previews and import context across workspace switches. */
function useWorkspaceDrafts() {
  const shoot = useShootImport();
  const [newDocOpen, setNewDocOpen] = React.useState(false);
  const [collageOpen, setCollageOpen] = React.useState(false);
  const [aiPreview, setAiPreview] = React.useState<{ photoId: string; url: string } | null>(null);
  const lastUncroppedFrame = React.useRef<boolean | undefined>(undefined);
  return {
    shoot, newDocOpen, setNewDocOpen, collageOpen, setCollageOpen,
    aiPreview, setAiPreview, lastUncroppedFrame,
  };
}

interface RetouchWorkspaceProps {
  active: boolean;
  theme: Theme;
  onWorkspaceChange: (next: Workspace) => void;
}

export function RetouchWorkspace({ active, ...props }: RetouchWorkspaceProps) {
  const drafts = useWorkspaceDrafts();
  return active ? <RetouchEditor {...props} drafts={drafts} /> : null;
}

function RetouchEditor({ theme, onWorkspaceChange, drafts }: Omit<RetouchWorkspaceProps, 'active'> & { drafts: ReturnType<typeof useWorkspaceDrafts> }): React.ReactElement {
  const {
    shoot, newDocOpen, setNewDocOpen, collageOpen, setCollageOpen,
    aiPreview, setAiPreview, lastUncroppedFrame,
  } = drafts;
  const { buoiHop, goiYBuoi, pick, moBuoiMoi, suaBuoiDangMo, quanLyBuoi, dongBuoiHop, moThuMucBuoi } = shoot;
  const t = useT();
  React.useEffect(startHealthWatch, []);
  const s = useStore(useShallow(selectEditorState));
  // Keep the filmstrip selector stable during high-frequency slider edits.
  const [selectFilmstrip] = React.useState(makeFilmstripSelector);
  const stripPhotos = useStore(selectFilmstrip);
  const gridMode = useStore((x) => x.gridMode);
  const openNewDocument = React.useCallback(() => setNewDocOpen(true), [setNewDocOpen]);

  const openCopyEdits = React.useCallback(() => useStore.getState().setCopyEditsOpen(true), []);
  const closeCopyEdits = React.useCallback(() => useStore.getState().setCopyEditsOpen(false), []);
  const copyEditsFromDialog = React.useCallback(
    (sections: SectionId[], cheDo: 'gan' | 'cong') => useStore.getState().copyEdits(sections, cheDo),
    [],
  );
  const openCollage = React.useCallback(() => setCollageOpen(true), [setCollageOpen]);

  const onStripSelect = React.useCallback((id: string, mode: ThumbSelectMode) => {
    const store = useStore.getState();
    if (mode === 'range') store.selectRangeTo(id);
    else if (mode === 'toggle') store.toggleSelected(id, true);
    else store.selectPhoto(id);
  }, []);
  const addPhotosFromStrip = React.useCallback(() => void pick('files'), [pick]);
  const openFolderFromStrip = React.useCallback(() => void pick('folder'), [pick]);
  const onStripRate = React.useCallback(
    (id: string, n: number) => useStore.getState().setRating(id, n as never),
    [],
  );
  const toggleCompare = React.useCallback(() => {
    const store = useStore.getState();
    store.setViewMode(store.viewMode === 'split' ? 'after' : 'split');
  }, []);

  const togglePickBatch = React.useCallback(() => {
    const store = useStore.getState();
    store.togglePick(store.cullTargetIds());
  }, []);
  const toggleRejectBatch = React.useCallback(() => {
    const store = useStore.getState();
    store.toggleReject(store.cullTargetIds());
  }, []);

  const holdingHeal = useHealStore((x) => x.tool) !== 'off';
  const holdingLiquify = useToolStore((x) => x.liquifyOn);
  const holdingMaskGroup = useToolStore((x) => x.maskGroup);
  const holdingWbPick = useToolStore((x) => x.wbPick);
  const holdingTat = useToolStore((x) => x.tat) !== null;
  const aiImageFullFrame = useToolStore((x) => x.aiImageFullFrame);
  const maskRadius = useToolStore((x) => x.maskRadius);
  const aiEraseStrokes = useAiEraseStrokes();
  const collageDoc = isCollage(s.photoId ? s.photos[s.photoId] : null);
  const anhDangMo = s.photoId ? s.photos[s.photoId] : null;
  const khoGocDo = khoAnhGoc(anhDangMo);
  const khoGocW = khoGocDo?.w ?? null;
  const khoGocH = khoGocDo?.h ?? null;
  const khoGoc = React.useMemo(
    () => (khoGocW !== null && khoGocH !== null ? { w: khoGocW, h: khoGocH } : null),
    [khoGocW, khoGocH],
  );
  const cropCuaAnh = anhDangMo?.params.crop ?? null;
  const chieu = React.useMemo(() => chieuNet(cropCuaAnh, khoGoc), [cropCuaAnh, khoGoc]);
  const camCoTabNay = coCuaTab(s.section, {
    heal: holdingHeal,
    liquify: holdingLiquify,
    maskGroup: holdingMaskGroup,
    bgSpotPick: s.bgSpotPick,
    wbPick: holdingWbPick,
    tat: holdingTat,
  });
  const uncroppedFrame =
    (s.section === 'ai' && aiImageFullFrame) ||
    (s.section === 'crop' && s.cropEditing && !collageDoc) ||
    (chieu === null && camCoTabNay);
  const viSaoKhungGoc = chieu === null && camCoTabNay
    ? viSaoKhungGocCua(cropCuaAnh, khoGoc)
    : null;

  React.useEffect(() => {
    const previous = lastUncroppedFrame.current;
    lastUncroppedFrame.current = uncroppedFrame;
    if (previous === undefined || previous === uncroppedFrame) return;
    const state = useStore.getState();
    const photo = state.photoId ? state.photos[state.photoId] : null;
    if (photo && cropSignature(photo.params) !== null) {
      state.requestPreview({ kind: 'commit', changed: new Set(['crop']) });
    }
  }, [lastUncroppedFrame, uncroppedFrame]);

  const restartEngineFromViewer = React.useCallback(async () => {
    const store = useStore.getState();
    const r = await restartEngine();
    if (r === 'busy') {
      store.pushToast('warn', t('An export is still running — wait for it to finish or cancel it before restarting the engine.'));
      return;
    }
    await store.checkHealth();
    if (r === 'up') {
      store.invalidateSessions();
      store.requestPreview({ kind: 'commit', changed: new Set() });
    } else {
      store.pushToast('error', t('The engine did not come back — open Control Center for the reason.'));
    }
  }, [t]);

  const photo = s.photoId ? s.photos[s.photoId] : null;
  const analysis = photo?.analysis ?? null;
  const aiPreviewUrl = aiPreview && aiPreview.photoId === s.photoId ? aiPreview.url : null;

  const cropTurns = (() => {
    const raw = photo?.params.crop.quarter_turns;
    return typeof raw === 'number' && Number.isFinite(raw) ? ((Math.round(raw) % 4) + 4) % 4 : 0;
  })();
  const imageAspect =
    photo?.meta && photo.meta.width > 0 && photo.meta.height > 0
      ? photo.meta.width / photo.meta.height
      : null;
  const cropFrameAspect =
    imageAspect !== null ? (cropTurns % 2 === 1 ? 1 / imageAspect : imageAspect) : null;

  const get = React.useCallback<PanelContext['get']>(
    (path) => (photo ? read(photo.params, path) : undefined),
    [photo],
  );
  const set = React.useCallback<PanelContext['set']>(
    (path, value, phase, cach) => s.setParam(path as ParamPath, value, phase, cach),
    [s],
  );
  const soAnhNhom = s.chinhDongLoat ? nhomDongLoat(s.selectedIds, s.photoId).length : 0;
  const nhom = React.useMemo<PanelContext['nhom']>(
    () => (soAnhNhom >= 2 ? { soAnh: soAnhNhom, lech: s.lechNhom } : undefined),
    [soAnhNhom, s.lechNhom],
  );

  const noFace = analysis != null && analysis.faces === 0;
  const warnings = noFace
    ? {
        portrait: 'No face detected in this photo',
        makeup: 'No face detected in this photo',
        reshape: 'No face detected in this photo',
      }
    : undefined;

  const isCanvasDoc = isCanvas(photo);
  const disabledSections = isCanvasDoc ? CANVAS_DISABLED_SECTIONS : undefined;
  const effectiveSection: SectionId =
    isCanvasDoc && disabledSections?.[s.section] ? 'design' : s.section;

  const Panel = PANELS[effectiveSection];

  const exportIds = exportBatchIds(s.selectedIds, s.photoId);

  const collageFirstSize = React.useMemo(() => {
    let hasPhoto = false;
    for (const id of s.photoIds) {
      const p = s.photos[id];
      if (!p || isCanvas(p)) continue;
      hasPhoto = true;
      if (p.meta && p.meta.width > 0 && p.meta.height > 0) {
        return { w: p.meta.width, h: p.meta.height };
      }
    }
    return hasPhoto ? FALLBACK_FIRST_SIZE : null;
  }, [s.photoIds, s.photos]);
  const collageSeedIds = React.useMemo(
    () =>
      s.selectedIds.filter((id) => {
        const p = s.photos[id];
        return !!p && !isCanvas(p);
      }),
    [s.selectedIds, s.photos],
  );
  useWorkspaceCommands([
    { label: t('Add photos'), path: '/photo.open', run: () => void pick('files') },
    { label: t('New document'), path: '/canvas.new', run: openNewDocument },
    { label: t('Export photos'), path: '/photo.export', available: exportIds.length > 0, run: () => s.setExportOpen(true) },
  ]);
  return (
    <Shell
      documentName={photo?.name}
      dimensions={photo?.meta?.width && photo.meta.height ? `${photo.meta.width} × ${photo.meta.height}` : undefined}
      header={
        <Header
          workspace="retouch"
          onWorkspaceChange={onWorkspaceChange}
          canUndo={s.canUndo}
          canRedo={s.canRedo}
          onUndo={s.undo}
          onRedo={s.redo}
          exportCount={exportIds.length}
          onOpenPhotos={() => void pick('folder')}
          onAddPhotos={() => void pick('files')}
          onStartBlank={openNewDocument}
          onCollage={openCollage}
          buoiSlot={
            <div className="flex min-w-0 items-center gap-2">
              <BuoiChupBar
                onBuoiMoi={moBuoiMoi}
                onSuaBuoi={suaBuoiDangMo}
                onQuanLyBuoi={quanLyBuoi}
                onMoThuMuc={moThuMucBuoi}
              />
              <NutAlbum />
            </div>
          }
          onOpenExportDialog={() => s.setExportOpen(true)}
          onExport={() => void s.startExport(exportIds)}
          onOpenControlCenter={() => s.setControlCenterOpen(true)}
          theme={theme}
          onToggleTheme={s.toggleTheme}
          faceOverlay={s.faceOverlay}
          onToggleFaceOverlay={() => s.setFaceOverlay(!s.faceOverlay)}
          onClearAll={s.clearAllEdits}
          health={s.health}
          healthState={s.healthState}
        />
      }
      rail={
        <Rail
          section={effectiveSection}
          onSectionChange={s.setSection}
          warnings={warnings}
          disabled={disabledSections}
        />
      }
      viewer={gridMode ? (
        <GridView />
      ) : (
        <ViewerPan
          faces={s.faceGeom?.faces}
          seg={s.faceGeom?.seg}
          contours={s.faceGeom?.contours}
          overlayLayers={s.faceOverlay ? s.overlayLayers : undefined}
          beforeUrl={photo?.beforeUrl ?? null}
          afterUrl={aiPreviewUrl ?? photo?.afterUrl ?? null}
          canvas={photo?.canvas ?? null}
          fileName={photo?.name ?? null}
          viewMode={s.viewMode}
          onViewModeChange={s.setViewMode}
          onRetryPreview={() => s.requestPreview({ kind: 'commit', changed: new Set() })}
          onRestartEngine={restartEngineFromViewer}
          comparable={Boolean(photo?.afterUrl)}
          sourceWidth={photo?.meta?.width}
          sourceHeight={photo?.meta?.height}
          photoPath={photo?.path ?? null}
          photoParams={aiPreviewUrl ? null : (photo?.params as unknown as Record<string, unknown> ?? null)}
          onPickPhotos={() => void pick('files')}
          onPickFolder={() => void pick('folder')}
          onStartBlankCanvas={openNewDocument}
          onStartCollage={openCollage}
          onDropFiles={(files) => void pick(files)}
          onDropPaths={(paths) => void pick({ paths })}
          spotActive={s.section === 'bg' && s.bgSpotPick}
          spots={photo?.params.background.spots}
          onSpotsChange={(next) => s.setParam('background.spots', next as never, 'commit')}
          healStrokes={readStrokes<HealStrokeAny>(read(photo?.params, 'heal.strokes'))}
          onHealStrokesChange={(next) => s.setParam('heal.strokes' as ParamPath, next as never, 'commit')}
          liquifyStrokes={readStrokes<LiquifyStroke>(read(photo?.params, 'liquify.strokes'))}
          onLiquifyStrokesChange={(next) => s.setParam('liquify.strokes' as ParamPath, next as never, 'commit')}
          aiVung={s.section === 'ai' && photo?.meta?.width && photo?.meta?.height
            ? {
              kho: { w: photo.meta.width, h: photo.meta.height },
              anh: photo.path,
              dangCamCo: holdingMaskGroup === AI_ERASE_GROUP,
            }
            : null}
          maskStrokes={holdingMaskGroup === AI_ERASE_GROUP
            ? aiEraseStrokes
            : readStrokes<LocalMaskStroke>(read(photo?.params, 'local.strokes'))}
          onMaskStrokesChange={(next) => {
            if (holdingMaskGroup === AI_ERASE_GROUP) { datNet(next); return; }
            s.setParam('local.strokes' as ParamPath, next as never, 'commit');
          }}
          cropActive={s.section === 'crop' && s.cropEditing && !collageDoc}
          chieu={uncroppedFrame ? null : chieu}
          viSaoKhungGoc={viSaoKhungGoc}
          cropRect={photo?.params.crop.rect}
          cropAspect={photo?.params.crop.aspect}
          cropFrameAspect={cropFrameAspect}
          onCropChange={(rect, phase) => s.setParam('crop.rect', rect as never, phase)}
          error={photo?.error ?? null}
          cull={photo?.cull ?? 'none'}
          onSkipPhoto={() => s.photoId && s.removePhoto(s.photoId)}
          onRetryPhoto={() => s.photoId && s.reloadPhoto(s.photoId)}
        />
      )}
      panel={
        <div className="flex h-full min-h-0 flex-col bg-surface">
          <div className="bench-caption">
            <strong className="flex-1 truncate text-ink">{t(PANEL_TITLE[effectiveSection])}</strong>
            <div className="flex shrink-0 items-center gap-1">
              <TabHeaderActions section={effectiveSection} hasPhoto={Boolean(photo)} />
            </div>
          </div>
          <div data-cuon-mo className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <Panel
              src={photo?.afterUrl ?? photo?.beforeUrl ?? null}
              analysis={analysis as unknown as Record<string, unknown> | null}
              onSubjectChange={(next) => s.setSubject(next as never)}
              subjectEditsPending={photo ? hasSubjectGroupEdits(photo.params) : false}
              layers={s.overlayLayers}
              onLayersChange={s.setOverlayLayers}
              hasContourData={Boolean(s.faceGeom?.contours?.some(Boolean))}
              hasFace={Boolean(s.faceGeom?.faces?.length)}
              get={get}
              set={set}
              nhom={nhom}
              bypassed={s.groupBypassed}
              onToggleBypass={s.toggleBypass}
              openGroups={s.openGroups}
              onToggleOpen={s.toggleGroupOpen}
              onResetGroup={(g) => s.resetGroup(g as never)}
              onBrush={(g) => {
                const tools = useToolStore.getState();
                tools.setMaskGroup(tools.maskGroup === g ? null : g);
              }}
              brushGroup={holdingMaskGroup}
              rollDeg={analysis?.roll_deg}
              imageAspect={imageAspect}
              aiErase={createAiErasePort(photo, holdingMaskGroup === AI_ERASE_GROUP, maskRadius)}
              onSinhAnh={(duong) => {
                const st = useStore.getState();
                st.addPhotos([duong]);
                st.selectPhoto(duong);
              }}
              onBoAnhSinh={(duong) => useStore.getState().removePhoto(duong)}
              onAiPreview={(url) =>
                setAiPreview(url && s.photoId ? { photoId: s.photoId, url } : null)
              }
              onOpenControlCenter={() => s.setControlCenterOpen(true)}
              onPickPhotos={() => void pick('files')}
              onStartBlank={openNewDocument}
              disabled={!photo}
            />
            <PresetSection section={effectiveSection} disabled={!photo} />
          </div>
        </div>
      }
      filmstrip={
        <HoanSauKhungDau hoan={stripPhotos.length > NGUONG_ANH_HOAN}>
        <Filmstrip
          photos={stripPhotos}
          photoId={s.photoId}
          selectedIds={s.selectedIds}
          onSelect={onStripSelect}
          onAddPhotos={addPhotosFromStrip}
          onOpenFolder={openFolderFromStrip}
          onStartBlank={openNewDocument}
          onCollage={openCollage}
          onRate={onStripRate}
          onTogglePick={togglePickBatch}
          onToggleReject={toggleRejectBatch}
          comparing={s.viewMode === 'split'}
          onToggleCompare={toggleCompare}
          onCopyEdits={openCopyEdits}
        />
        </HoanSauKhungDau>
      }
      overlays={
        <>
          <WorkspaceSettings
            overlaySlot={
              <OverlayControls
                bare
                value={s.overlayLayers}
                onChange={s.setOverlayLayers}
                hasContourData={Boolean(s.faceGeom?.contours?.some(Boolean))}
                disabled={!photo || !s.faceGeom?.faces?.length}
              />
            }
            workspace="retouch"
          />

          <CopyEditsDialog
            open={s.isCopyEditsOpen}
            onClose={closeCopyEdits}
            params={photo?.params ?? null}
            sourceName={photo?.name ?? null}
            onCopy={copyEditsFromDialog}
          />
          <NewDocumentDialog
            open={newDocOpen}
            onClose={() => setNewDocOpen(false)}
            onCreate={(spec) => {
              s.startBlankCanvas(spec);
              setNewDocOpen(false);
            }}
            currentPhotoSize={
              photo?.meta && photo.meta.width > 0 && photo.meta.height > 0
                ? { w: photo.meta.width, h: photo.meta.height }
                : null
            }
          />
          <CollageSetupDialog
            open={collageOpen}
            onClose={() => setCollageOpen(false)}
            onCreate={(doc) => {
              s.startCollage(doc);
              setCollageOpen(false);
            }}
            firstPhotoSize={collageFirstSize}
            selectedPhotoIds={collageSeedIds}
          />
          <BuoiChupDialog
            open={buoiHop.open}
            cheDo={buoiHop.cheDo}
            onClose={dongBuoiHop}
            goiY={goiYBuoi}
            onMoThuMuc={moThuMucBuoi}
          />
          <AlbumScreen />
          <PhimTatToanApp />
          <ToastViewport />
        </>
      }
    />
  );
}
