import type { ComponentType, ReactNode } from 'react';

export const workspaces = [
  { id: 'cut', label: 'Fast Cut', title: 'FastCut::Engine' },
  { id: 'retouch', label: 'Retouch', title: 'Retouch::Engine' },
  { id: 'download', label: 'Download', title: 'Download::Engine' },
] as const;
export type Workspace = (typeof workspaces)[number]['id'];

export interface CountSource {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => number;
}

export interface MediaWorkspaceEntry {
  countSource: CountSource;
  id: Exclude<Workspace, 'retouch'>;
  wordmark: string;
  Body: ComponentType<{ header: ReactNode; overlays: ReactNode }>;
  Actions: ComponentType;
  Settings: ComponentType;
  Status?: ComponentType;
  restore?: () => void | Promise<unknown>;
  isBusy: () => boolean;
  busyMessage: string;
}
