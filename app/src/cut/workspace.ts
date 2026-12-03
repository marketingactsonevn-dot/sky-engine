import { useStore } from './store/useStore';
import type { MediaWorkspaceEntry } from '../shell/workspace';
import { CutWorkspace } from './CutWorkspace';
import { CutBrandStatus } from './components/CutBrandStatus';
import { CutHeaderActions } from './components/CutHeaderActions';
import { CutSettingsSection } from './components/CutSettingsSection';
import { isBatchRunning } from './services/mediaExportService';
import { restoreCutSession } from './services/sessionAutosave';

export const fastCut = {
  id: 'cut',
  countSource: {
    subscribe: useStore.subscribe,
    getSnapshot: () => useStore.getState().segments.filter((s) => !s.isSource).length,
  },
  wordmark: 'FASTCUT::ENGINE',
  Body: CutWorkspace,
  Actions: CutHeaderActions,
  Settings: CutSettingsSection,
  Status: CutBrandStatus,
  restore: restoreCutSession,
  isBusy: isBatchRunning,
  busyMessage: 'A render batch is still writing clips — stop it or let it finish before switching workspace.',
} satisfies MediaWorkspaceEntry;
