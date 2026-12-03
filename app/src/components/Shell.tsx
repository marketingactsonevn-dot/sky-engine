import React from 'react';
import { Image as ImageIcon, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { ShellNganProvider, useShellNganDo } from '../hooks/useShellNgan';
import { useT } from '../lib/i18n';

export interface ShellProps {
  header: React.ReactNode;
  rail: React.ReactNode;
  viewer: React.ReactNode;
  panel: React.ReactNode;
  filmstrip: React.ReactNode;
  overlays?: React.ReactNode;
  documentName?: string;
  dimensions?: string;
}

/** Pro 3-column studio desk: left tool rail · center monitor + filmstrip · collapsible right inspector. */
export function Shell({ header, rail, viewer, panel, filmstrip, overlays, documentName, dimensions }: ShellProps) {
  const t = useT();
  const root = React.useRef<HTMLDivElement | null>(null);
  const short = useShellNganDo(root);
  const [toolsOpen, setToolsOpen] = React.useState(true);
  return (
    <ShellNganProvider value={short}>
      <div ref={root} className="retouch-workbench h-app-shell">
        {header}
        <main className="photo-desk" data-tools-open={toolsOpen}>
          {rail}
          <div className="photo-monitor">
            <div className="bench-caption">
              <ImageIcon aria-hidden="true" />
              <strong>{documentName || t('Image viewer')}</strong>
              {dimensions && <code>{dimensions}</code>}
              <button
                type="button"
                className="pane-trigger pane-end"
                aria-expanded={toolsOpen}
                aria-controls="photo-tools"
                aria-label={toolsOpen ? t('Hide tools') : t('Show tools')}
                title={toolsOpen ? t('Hide tools') : t('Show tools')}
                onClick={() => setToolsOpen((v) => !v)}
              >
                {toolsOpen ? <PanelRightClose /> : <PanelRightOpen />}
              </button>
            </div>
            <div className="photo-stage">{viewer}</div>
            <div className="photo-library">{filmstrip}</div>
          </div>
          <aside className="photo-tools" id="photo-tools" hidden={!toolsOpen}>
            <div className="photo-parameters">{panel}</div>
          </aside>
        </main>
        {overlays}
      </div>
    </ShellNganProvider>
  );
}
