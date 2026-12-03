import { useEffect, useState } from 'react';
import type { Theme, Workspace } from './components/Header';
import { LoXuatDoDangHost } from './components/LoXuatDoDangDialog';
import { fastCut } from './cut/workspace';
import { download } from './download/workspace';
import { useT } from './lib/i18n';
import { apMau } from './lib/mauThuongHieu';
import { ExportDialogHost } from './retouch/ExportDialogHost';
import { RetouchBackground } from './retouch/RetouchBackground';
import { RetouchWorkspace } from './retouch/RetouchWorkspace';
import { WorkspaceDock } from './shell/WorkspaceDock';
import { StudioConsole } from './shell/StudioConsole';
import { MediaWorkspace } from './shell/MediaWorkspace';
import { useStore } from './store/useStore';

function useAppTheme(): Theme {
  const preference = useStore((s) => s.theme);
  const [system, setSystem] = useState<Theme>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystem(query.matches ? 'dark' : 'light');
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  const theme = preference === 'system' ? system : preference;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    apMau(undefined, theme);
  }, [theme]);
  return theme;
}

const photoCount = { subscribe: useStore.subscribe, getSnapshot: () => useStore.getState().photoIds.length };
const media = { cut: fastCut, download };

export function App() {
  const workspace = useStore((s) => s.workspace);
  const theme = useAppTheme();
  const t = useT();

  function switchWorkspace(next: Workspace) {
    const state = useStore.getState();
    if (next === state.workspace) return;
    const current = state.workspace === 'retouch' ? undefined : media[state.workspace];
    if (current?.isBusy()) {
      state.pushToast('warn', t(current.busyMessage));
      return;
    }
    state.setWorkspace(next);
  }

  return (
    <>
      <RetouchBackground />
      <ExportDialogHost />
      <LoXuatDoDangHost />
      <div className="studio-window">
        <WorkspaceDock workspace={workspace} theme={theme} onNavigate={switchWorkspace} />
        <div className="studio-editor">
          <RetouchWorkspace active={workspace === 'retouch'} theme={theme} onWorkspaceChange={switchWorkspace} />
          {workspace !== 'retouch' && <MediaWorkspace entry={media[workspace]} theme={theme} onWorkspaceChange={switchWorkspace} />}
        </div>
        <StudioConsole workspace={workspace} countSource={workspace === 'retouch' ? photoCount : media[workspace].countSource} onNavigate={switchWorkspace} />
      </div>
    </>
  );
}
