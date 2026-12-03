import { useStore } from './store/useStore';
import type { MediaWorkspaceEntry } from '../shell/workspace';
import { DownloadWorkspace } from './DownloadWorkspace';
import { DownloadBrandStatus } from './components/DownloadBrandStatus';
import { DownloadHeaderActions } from './components/DownloadHeaderActions';
import { DownloadSettingsSection } from './components/DownloadSettingsSection';
import { downloadBusyMessage, isDownloadQueueRunning } from './services/queueRunState';

export const download = {
  id: 'download',
  countSource: { subscribe: useStore.subscribe, getSnapshot: () => useStore.getState().items.length },
  wordmark: 'DOWNLOAD::ENGINE',
  Body: DownloadWorkspace,
  Status: DownloadBrandStatus,
  Actions: DownloadHeaderActions,
  Settings: DownloadSettingsSection,
  isBusy: isDownloadQueueRunning,
  busyMessage: downloadBusyMessage,
} satisfies MediaWorkspaceEntry;
