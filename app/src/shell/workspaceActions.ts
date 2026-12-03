import type { Workspace } from './workspace';
import { useStore } from '../store/useStore';

export type NoticeKind = 'info' | 'warn' | 'error';

export function notify(kind: NoticeKind, text: string, action?: { label: string; onClick: () => void }): void {
  useStore.getState().pushToast(kind === 'info' ? 'ok' : kind, text, { sticky: kind === 'error', ...(action ? { action } : {}) });
}

export function openHostControlCenter(): void {
  useStore.getState().setControlCenterOpen(true);
}

export function currentWorkspace(): Workspace {
  return useStore.getState().workspace;
}

export function setHostWorkspace(workspace: Workspace): void {
  useStore.getState().setWorkspace(workspace);
}

export function subscribeWorkspace(listener: (workspace: Workspace) => void): () => void {
  return useStore.subscribe((next, previous) => {
    if (next.workspace !== previous.workspace) listener(next.workspace);
  });
}
