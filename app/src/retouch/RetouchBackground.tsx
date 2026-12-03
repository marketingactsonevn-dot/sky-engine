import React from 'react';
import { initBuoiChupPersistence } from '../lib/buoiChupPersist';
import { initAlbumPersistence } from '../store/useAlbumStore';
import { usePreviewScheduler } from './preview/usePreviewScheduler';
import { setStoreJobRunning } from '../lib/exportRunState';
import { ghiNhanSuCo } from '../lib/telemetryRunState';
import { initRetouchSessionPersistence, useStore } from '../store/useStore';
import { useT } from '../lib/i18n';
import { browseFolder as apiBrowseFolder, isJobTerminal } from '../lib/api';

export function RetouchBackground() {
  const t = useT();
  const healthState = useStore((state) => state.healthState);
  usePreviewScheduler();

  const daBaoJob = React.useRef<string | null>(null);
  React.useEffect(
    () =>
      useStore.subscribe((state) => {
        setStoreJobRunning(!!state.job && !isJobTerminal(state.job.state));
        const j = state.job;
        if (j && j.state === 'failed' && daBaoJob.current !== j.id) {
          daBaoJob.current = j.id;
          ghiNhanSuCo('lo-xuat-hong', {
            daXong: j.done,
            tong: j.total,
            ...(j.error ? { loi: j.error } : {}),
          });
        }
      }),
    [],
  );

  React.useEffect(() => {
    const s = useStore.getState();
    void s.checkHealth();
    void s.loadTuning();
    void s.loadPresets();
    // Restore only after the scheduler is installed. Shoot recovery waits for photo recovery.
    initRetouchSessionPersistence();
    initBuoiChupPersistence();
    initAlbumPersistence();
  }, []);
  const outputDirCheckedRef = React.useRef(false);
  React.useEffect(() => {
    if (healthState !== 'ok' || outputDirCheckedRef.current) return;
    outputDirCheckedRef.current = true;
    const dir = useStore.getState().outputDir;
    if (!dir) return;
    void apiBrowseFolder(dir, 0).catch((e: unknown) => {
      const status = typeof e === 'object' && e && 'status' in e ? (e as { status?: number }).status : undefined;
      if (status !== 404) return;
      const store = useStore.getState();
      if (store.outputDir !== dir) return; // người dùng đã đổi trong lúc chờ
      store.setOutputDir(null);
      store.pushToast('warn', t('Export folder «{dir}» no longer exists — exports go to Desktop until you pick another.', { dir }));
    });
  }, [healthState, t]);
  return null;
}
