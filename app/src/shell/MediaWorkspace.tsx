import { useEffect } from 'react';
import { Header, type Theme, type Workspace } from '../components/Header';
import { WorkspaceSettings } from './WorkspaceSettings';
import { PhimTatToanApp } from '../components/phimtat/PhimTatToanApp';
import { ToastViewport } from '../components/ToastViewport';
import { useStore } from '../store/useStore';
import type { MediaWorkspaceEntry } from './workspace';

type Props = {
  entry: MediaWorkspaceEntry;
  theme: Theme;
  onWorkspaceChange: (next: Workspace) => void;
};

export function MediaWorkspace({ entry, theme, onWorkspaceChange }: Props) {
  const { Body, Actions, Settings, Status, wordmark } = entry;
  const setOpen = useStore((s) => s.setControlCenterOpen);
  const toggleTheme = useStore((s) => s.toggleTheme);
  useEffect(() => {
    void entry.restore?.();
  }, [entry]);
  const controls = { theme, onToggleTheme: toggleTheme, onOpenControlCenter: () => setOpen(true) };
  return (
    <Body
      header={
        <Header
          {...controls} workspace={entry.id} onWorkspaceChange={onWorkspaceChange} wordmark={wordmark}
          status={Status ? <Status /> : null}
          actions={<Actions />}
        />
      }
      overlays={
        <>
          <WorkspaceSettings
            workspace={entry.id}
            cutSlot={entry.id === 'cut' ? <Settings /> : undefined}
            downloadSlot={entry.id === 'download' ? <Settings /> : undefined}
          />
          <PhimTatToanApp />
          <ToastViewport placement="top" />
        </>
      }
    />
  );
}
