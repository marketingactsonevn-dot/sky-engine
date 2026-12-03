import { notify } from '../shell/workspaceActions';
export { notify, openHostControlCenter, type NoticeKind } from '../shell/workspaceActions';
import { useStore as useDownloadStore } from './store/useStore';
import { downloadBusyMessage, isDownloadQueueRunning } from './services/queueRunState';
import { moTrongFastCut } from '../lib/moTrongFastCut';
import { getLang, translate } from '../lib/i18n';

export function downloadOutputDirectory(): string | null {
  return useDownloadStore.getState().settings.outputDir || null;
}

export function openInFastCut(path: string): void {
  moTrongFastCut(path, () => {
    if (!isDownloadQueueRunning()) return false;
    notify('warn', translate(getLang(), downloadBusyMessage));
    return true;
  });
}
