import { ControlCenter, type ControlCenterProps } from '../components/ControlCenter';
import { useStore } from '../store/useStore';

type Props = Pick<ControlCenterProps, 'workspace' | 'overlaySlot' | 'cutSlot' | 'downloadSlot'>;

function engineRestarted() {
  const state = useStore.getState();
  void state.checkHealth();
  state.invalidateSessions();
}

function tuningSaved() {
  const state = useStore.getState();
  state.invalidateSessions();
  state.requestPreview({ kind: 'tuning' });
}

/** Workspaces supply their own panels. Engine changes take effect the same way in every tab. */
export function WorkspaceSettings(props: Props) {
  const open = useStore((state) => state.isControlCenterOpen);
  const setOpen = useStore((state) => state.setControlCenterOpen);
  const ipd = useStore((state) => state.photoId ? state.photos[state.photoId]?.analysis?.ipd : undefined);
  return (
    <ControlCenter
      {...props} open={open} onClose={() => setOpen(false)} ipd={ipd}
      onEngineRestarted={engineRestarted} onSaved={tuningSaved}
    />
  );
}
