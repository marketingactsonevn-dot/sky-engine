import { useLayoutEffect } from 'react';

export interface WorkspaceCommand {
  label: string;
  path: string;
  run: () => void;
  available?: boolean;
}

let active: readonly WorkspaceCommand[] = [];

/** Only the mounted editor registers commands. Resolve again on Enter in case a job started. */
export function useWorkspaceCommands(commands: readonly WorkspaceCommand[]) {
  useLayoutEffect(() => {
    active = commands;
    return () => { if (active === commands) active = []; };
  }, [commands]);
}

export function workspaceCommands(): WorkspaceCommand[] {
  return active.filter(item => item.available !== false).map(({label, path}) => ({
    label, path,
    run: () => active.find(item => item.path === path && item.available !== false)?.run(),
  }));
}
