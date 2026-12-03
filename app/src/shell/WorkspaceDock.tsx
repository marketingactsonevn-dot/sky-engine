import { Clapperboard, Download, Moon, Settings2, SlidersHorizontal, Sun } from 'lucide-react';
import { Logo } from '../components/Logo';
import { useI18n } from '../lib/i18n';
import { mod } from '../lib/platform';
import { useStore } from '../store/useStore';
import { workspaces, type Workspace } from './workspace';

const icons = { cut: Clapperboard, retouch: SlidersHorizontal, download: Download };

export function WorkspaceDock({ workspace, theme, onNavigate }: {
  workspace: Workspace;
  theme: 'light' | 'dark';
  onNavigate: (next: Workspace) => void;
}) {
  const { lang, t, toggle } = useI18n();
  const openCommands = () => window.dispatchEvent(new CustomEvent('sky:open-commands'));

  return (
    <aside className="workbench-dock">
      <div className="dock-brand"><Logo size={20} /><span>SKY Engine</span></div>
      <nav className="studio-tabs dock-workspaces" aria-label={t('Workspace')}>
        {workspaces.map(({ id, label }) => {
          const Icon = icons[id];
          return (
            <button
              key={id}
              type="button"
              title={label}
              aria-pressed={workspace === id}
              className="h-full px-3"
              onClick={() => onNavigate(id)}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <button
        type="button"
        className="dock-cmd-trigger h-control-sm px-2"
        title={t('Command palette')}
        aria-label={t('Command palette')}
        onClick={openCommands}
      >
        <span className="dock-cmd-prompt" aria-hidden="true">&gt;_</span>
        <span className="dock-cmd-hint">{t('Find a command…')}</span>
        <kbd>{mod('K')}</kbd>
      </button>

      <div className="dock-utilities">
        <button
          type="button"
          className="h-control-sm px-2"
          aria-label={t('Config Hub')}
          title={t('Config Hub')}
          onClick={() => useStore.getState().setControlCenterOpen(true)}
        >
          <Settings2 aria-hidden="true" />
          <span className="dock-settings-label">{t('Settings')}</span>
        </button>
        <div className="dock-display">
          <button
            type="button"
            className="h-control-sm px-2"
            title={t('Switch language')}
            aria-label={t('Switch language')}
            onClick={toggle}
          >
            {lang.toUpperCase()}
          </button>
          <button
            type="button"
            className="size-control-sm"
            title={t('Change appearance')}
            aria-label={t('Change appearance')}
            onClick={() => useStore.getState().toggleTheme()}
          >
            {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </button>
        </div>
      </div>
    </aside>
  );
}
