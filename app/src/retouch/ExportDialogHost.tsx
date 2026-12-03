import React from 'react';
import { ExportDialog, type ExportScope, type ExportProgress } from '../components/ExportDialog';
import { timBuoi } from '../lib/buoiChup';
import { isDesktop } from '../lib/pick';
import { setDialogExportSnapshot } from '../lib/exportRunState';
import { ghiNhanSuCo } from '../lib/telemetryRunState';
import { countCull, useStore } from '../store/useStore';
import { useT } from '../lib/i18n';
import { isCanvas, isCollage, toPlainParams } from '../lib/types';
import { collageJobPayload } from '../lib/collage';
import { canvasJobPayload } from '../lib/canvasJob';
import { isJobTerminal, pickExportFolder as apiPickFolder, renderSize as apiRenderSize, revealPath as apiRevealPath } from '../lib/api';
import type { CollagePhotoSource } from '../lib/collage';

/** The dialog and its job subscription stay mounted when the editor changes. */
export const ExportDialogHost = React.memo(function ExportDialogHost(): React.ReactElement {
  const t = useT();
  const open = useStore((x) => x.isExportOpen);
  const settings = useStore((x) => x.exportSettings);
  const outputDir = useStore((x) => x.outputDir);
  const photoMap = useStore((x) => x.photos);
  const photoIds = useStore((x) => x.photoIds);
  const selectedIds = useStore((x) => x.selectedIds);
  const photoId = useStore((x) => x.photoId);
  const setExportOpen = useStore((x) => x.setExportOpen);
  const setExportSettings = useStore((x) => x.setExportSettings);
  const setOutputDir = useStore((x) => x.setOutputDir);
  const pushToast = useStore((x) => x.pushToast);
  const cancelPreview = useStore((x) => x.cancelPreview);

  const [scope, setScope] = React.useState<ExportScope>('edited');
  const wasOpenRef = React.useRef(false);
  React.useEffect(() => {
    if (open && !wasOpenRef.current) {
      setScope(selectedIds.length > 0 ? 'selected' : 'edited');
      setKeptOnly(false); // xem khối «CHỈ XUẤT ẢNH GIỮ» ngay dưới — không nhớ qua lần mở sau
    }
    wasOpenRef.current = open;
  }, [open, selectedIds]);

  const currentIds = React.useMemo(() => {
    const p = photoId ? photoMap[photoId] : undefined;
    return p ? [p.id] : [];
  }, [photoId, photoMap]);
  const editedIds = React.useMemo(
    () => photoIds.filter((id) => photoMap[id]?.dirty),
    [photoIds, photoMap],
  );
  const rawScopeIds = scope === 'current' ? currentIds : scope === 'selected' ? selectedIds : editedIds;
  const scopeCounts = React.useMemo(
    () => ({ current: currentIds.length, selected: selectedIds.length, edited: editedIds.length }),
    [currentIds, selectedIds, editedIds],
  );
  const scopeThumbs = React.useMemo(() => {
    const lay = (ids: readonly string[]): string[] => {
      const ra: string[] = [];
      for (const id of ids) {
        const u = photoMap[id]?.thumbUrl;
        if (u) ra.push(u);
        if (ra.length === 3) break;
      }
      return ra;
    };
    return { current: lay(currentIds), selected: lay(selectedIds), edited: lay(editedIds) };
  }, [currentIds, selectedIds, editedIds, photoMap]);

  const [keptOnly, setKeptOnly] = React.useState(false);
  const keptCount = React.useMemo(
    () => countCull(photoMap, rawScopeIds, 'pick'),
    [photoMap, rawScopeIds],
  );
  const scopeIds = React.useMemo(
    () => (keptOnly ? rawScopeIds.filter((id) => photoMap[id]?.cull === 'pick') : rawScopeIds),
    [keptOnly, rawScopeIds, photoMap],
  );

  const [srcSizes, setSrcSizes] = React.useState<ReadonlyMap<string, { w: number; h: number }>>(
    () => new Map(),
  );
  React.useEffect(() => {
    if (!open) return;
    const need = new Set<string>();
    for (const id of scopeIds) {
      const doc = photoMap[id]?.collage;
      if (!doc) continue;
      for (const tile of doc.tiles) {
        const src = tile.photoId ? photoMap[tile.photoId] : null;
        if (!src || isCanvas(src) || !src.path) continue;
        if (src.meta?.width && src.meta.height) continue;
        if (!srcSizes.has(src.path)) need.add(src.path);
      }
    }
    if (need.size === 0) return;
    let live = true;
    void Promise.all(
      [...need].map(async (path) => {
        try {
          const r = await apiRenderSize(path, {});
          if (r.width > 0 && r.height > 0) return [path, { w: r.width, h: r.height }] as const;
        } catch {
        }
        return null;
      }),
    ).then((ketQua) => {
      if (!live) return;
      const moi = ketQua.filter((x): x is NonNullable<typeof x> => x !== null);
      if (moi.length === 0) return;
      setSrcSizes((cu) => {
        const ra = new Map(cu);
        for (const [path, kho] of moi) ra.set(path, kho);
        return ra;
      });
    });
    return () => {
      live = false;
    };
  }, [open, scopeIds, photoMap, srcSizes]);

  const photos = React.useMemo(
    () =>
      scopeIds
        .map((id) => photoMap[id])
        .filter(Boolean)
        .map((p) => ({
          id: p.id,
          path: p.path,
          name: p.name,
          mp: p.meta?.mp,
          params: p.params as unknown as Record<string, unknown>,
          ...(isCollage(p) && p.collage
            ? {
                collage: (quality: 'canvas' | 'full') => {
                  const doc = p.collage!;
                  const sources: Record<string, CollagePhotoSource | undefined> = {};
                  for (const tile of doc.tiles) {
                    if (!tile.photoId || sources[tile.photoId]) continue;
                    const src = photoMap[tile.photoId];
                    if (src && !isCanvas(src)) {
                      sources[tile.photoId] = {
                        path: src.path,
                        params: toPlainParams(src.params),
                        srcW: src.meta?.width ?? srcSizes.get(src.path)?.w ?? null,
                        srcH: src.meta?.height ?? srcSizes.get(src.path)?.h ?? null,
                      };
                    }
                  }
                  return collageJobPayload(doc, sources, quality);
                },
              }
            : {}),
          ...(isCanvas(p) && !isCollage(p) ? { canvas: canvasJobPayload(p) } : {}),
        })),
    [scopeIds, photoMap, srcSizes],
  );

  const onClose = React.useCallback(() => setExportOpen(false), [setExportOpen]);
  const onChooseOutputDir = React.useCallback(() => {
    void (async () => {
      if (isDesktop()) {
        const { open: openDialog } = await import('@tauri-apps/plugin-dialog');
        const dir = await openDialog({ directory: true, multiple: false });
        if (typeof dir === 'string') setOutputDir(dir);
        return;
      }
      try {
        const r = await apiPickFolder();
        if (r.path) setOutputDir(r.path);
      } catch {
        pushToast('error', t('This engine build cannot open a folder picker — type the path instead.'));
      }
    })();
  }, [setOutputDir, pushToast, t]);
  const onRevealPath = React.useCallback(
    (path: string) => {
      void apiRevealPath(path).catch(() => {
        void navigator.clipboard?.writeText(path);
        pushToast('ok', t('Path copied to clipboard.'));
      });
    },
    [pushToast, t],
  );
  const onJobStarted = React.useCallback(() => cancelPreview(), [cancelPreview]);

  const khuonXuatIdCuaBuoi = useStore((x) => timBuoi(x.buois, x.buoiId)?.khuonXuatId ?? null);
  const tenKhachCuaBuoi = useStore((x) => timBuoi(x.buois, x.buoiId)?.tenKhach ?? null);
  const ngayChupCuaBuoi = useStore((x) => timBuoi(x.buois, x.buoiId)?.ngayChup ?? null);
  const thuMucGocCuaBuoi = useStore((x) => timBuoi(x.buois, x.buoiId)?.thuMucGoc[0] ?? null);
  const suaBuoi = useStore((x) => x.suaBuoi);
  const buoiIdHienTai = useStore((x) => x.buoiId);
  const onKhuonXuatIdChange = React.useCallback(
    (id: string | null) => {
      if (buoiIdHienTai) suaBuoi(buoiIdHienTai, { khuonXuatId: id });
    },
    [buoiIdHienTai, suaBuoi],
  );
  const goiYBuoi = React.useMemo(
    () =>
      buoiIdHienTai
        ? {
            tenKhach: tenKhachCuaBuoi ?? undefined,
            ngayChup: ngayChupCuaBuoi ?? undefined,
            khuonXuatId: khuonXuatIdCuaBuoi,
            thuMucGoc: thuMucGocCuaBuoi,
          }
        : undefined,
    [buoiIdHienTai, tenKhachCuaBuoi, ngayChupCuaBuoi, khuonXuatIdCuaBuoi, thuMucGocCuaBuoi],
  );

  const onProgress = React.useCallback((progress: ExportProgress | null) => {
    if (progress && progress.state === 'failed') {
      ghiNhanSuCo('lo-xuat-hong', { daXong: progress.done, tong: progress.total });
    }
    setDialogExportSnapshot(
      progress && !isJobTerminal(progress.state)
        ? {
            state: progress.state,
            done: progress.done,
            total: progress.total,
            frac: progress.frac ?? 0,
            soFile: progress.soFile,
          }
        : null,
    );
  }, []);

  return (
    <ExportDialog
      open={open}
      onClose={onClose}
      photos={photos}
      outputDir={outputDir}
      settings={settings}
      onSettingsChange={setExportSettings}
      onChooseOutputDir={onChooseOutputDir}
      onOutputDirChange={setOutputDir}
      onProgress={onProgress}
      scope={scope}
      onScopeChange={setScope}
      scopeCounts={scopeCounts}
      scopeThumbs={scopeThumbs}
      keptOnly={keptOnly}
      onKeptOnlyChange={setKeptOnly}
      keptCount={keptCount}
      keptTotal={rawScopeIds.length}
      onRevealPath={onRevealPath}
      onJobStarted={onJobStarted}
      goiYBuoi={goiYBuoi}
      onKhuonXuatIdChange={onKhuonXuatIdChange}
    />
  );
});
