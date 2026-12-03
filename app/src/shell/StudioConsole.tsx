import { workspaceCommands } from './workspaceCommands';
import { Fragment, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowDownUp, CornerDownLeft, Keyboard, Search, Terminal } from 'lucide-react';
import { DialogShell } from '../components/ui/DialogShell';
import { workspaces, type Workspace, type CountSource } from './workspace';
import { moBangPhimTat } from '../components/phimtat/PhimTatToanApp';
import { useI18n } from '../lib/i18n';
import { docPhim, khopPhim, nhanHopPhim, PHIM_TAT_DOI, PHIM_TAT_CUT_DOI } from '../lib/phimTat/dangKy';
import { useStore } from '../store/useStore';

const matchText = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();
function onKeysChanged(listener: () => void) {
  window.addEventListener(PHIM_TAT_DOI, listener);
  window.addEventListener(PHIM_TAT_CUT_DOI, listener);
  return () => {
    window.removeEventListener(PHIM_TAT_DOI, listener);
    window.removeEventListener(PHIM_TAT_CUT_DOI, listener);
  };
}

export function StudioConsole({ workspace, countSource, onNavigate }: {
  workspace: Workspace;
  countSource: CountSource;
  onNavigate: (workspace: Workspace) => void;
}) {
  const { t, toggle: toggleLanguage } = useI18n();
  const count = useSyncExternalStore(countSource.subscribe, countSource.getSnapshot);
  const shortcut = useSyncExternalStore(onKeysChanged, () => docPhim(workspace)['chung.command']?.[0] ?? '');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const lastPointer = useRef<{ x: number; y: number }>({ x: -1, y: -1 });
  const listId = useId();
  useEffect(() => {
    const toggle = () => {
      setOpen((was) => {
        if (!was) {
          setQuery('');
          setActive(0);
        }
        return !was;
      });
    };
    window.addEventListener('sky:open-commands', toggle);
    return () => window.removeEventListener('sky:open-commands', toggle);
  }, []);

  const commands = [
    ...(open ? workspaceCommands().map(cmd => ({ ...cmd, current: false, group: workspaces.find(w => w.id === workspace)!.label })) : []),
    ...workspaces.map(({ id, label }) => ({
      label, current: id === workspace, group: t('Workspace'), path: '~/sky/' + id, run: () => onNavigate(id),
    })),
    { current: false, group: t('Settings'), label: t('Config Hub'), path: '/settings', run: () => useStore.getState().setControlCenterOpen(true) },
    { current: false, group: t('Settings'), label: t('Keyboard shortcuts'), path: '/keys', run: moBangPhimTat },
    { current: false, group: t('Settings'), label: t('Change appearance'), path: '/theme', run: () => useStore.getState().toggleTheme() },
    { current: false, group: t('Settings'), label: t('Switch language'), path: '/lang', run: toggleLanguage },
  ].filter(({ label, path }) => matchText(label + ' ' + path).includes(matchText(query.trim())));
  useEffect(() => {
    if (open) document.getElementById(listId + '-' + active)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, listId, open]);

  const execute = (index: number) => {
    const cmd = commands[index];
    if (!cmd) return;
    setOpen(false);
    cmd.run();
  };
  const itemText = workspace === 'cut' ? t('{n} clips on timeline', { n: count })
    : workspace === 'retouch' ? t('{n} photos in library', { n: count }) : t('{n} queue items', { n: count });
  const compactShortcut = shortcut ? nhanHopPhim(shortcut).replace(/\s*\+\s*/g, '') : '';
  return (
    <>
      <footer className="studio-status">
        <span className="studio-mode-badge">SKY</span>
        <span className="studio-path"><Terminal aria-hidden="true" />~/sky/{workspace}</span>
        <span className="studio-count">{itemText}</span>
        <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setQuery(''); setActive(0); setOpen(true); }}>
          <Search aria-hidden="true" />{t('Command palette')}{compactShortcut && <kbd>{compactShortcut}</kbd>}
        </button>
        <button type="button" title={t('Keyboard shortcuts')} aria-label={t('Keyboard shortcuts')} onClick={moBangPhimTat}>
          <Keyboard aria-hidden="true" /><kbd>?</kbd>
        </button>
      </footer>
      {open && (
        <DialogShell
          initialFocusRef={input}
          closeLabel={t('Close')}
          onClose={() => setOpen(false)}
          title={t('Command palette')}
          lead={<Terminal size={16} />}
          width="md"
          footer={
            <div className="studio-cmd-foot">
              <span><kbd>↑↓</kbd> · <kbd>↵</kbd> · <kbd>Esc</kbd></span>
              <span>{commands.length}</span>
            </div>
          }
        >
          <label className="studio-search">
            <Search aria-hidden="true" />
            <input ref={input} role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
              aria-label={t('Find a command…')} placeholder={t('Find a command…')}
              aria-activedescendant={commands[active] ? listId + '-' + active : undefined} value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (khopPhim(e.nativeEvent, workspace) === 'chung.command') {
                  e.preventDefault();
                  setOpen(false);
                  return;
                }
                if (!commands.length) return;
                if (e.key === 'Enter') { e.preventDefault(); execute(active); }
                if (e.key === 'Home' || e.key === 'End') {
                  e.preventDefault();
                  setActive(e.key === 'Home' ? 0 : commands.length - 1);
                }
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((n) => (n + (e.key === 'ArrowDown' ? 1 : -1) + commands.length) % commands.length);
                }
              }} />
            <ArrowDownUp aria-hidden="true" /><CornerDownLeft aria-hidden="true" />
          </label>
          <div id={listId} role="listbox" aria-label={t('Command palette')} className="studio-commands">
            {commands.map((cmd, i) => <Fragment key={cmd.path}>
              {cmd.group !== commands[i - 1]?.group && <div role="presentation" className="command-group">{cmd.group}</div>}
              <button type="button" role="option" id={listId + '-' + i}
                data-current={cmd.current || undefined}
                tabIndex={-1} aria-selected={i === active}
                onPointerMove={(e) => {
                  if (e.clientX === lastPointer.current.x && e.clientY === lastPointer.current.y) return;
                  lastPointer.current = { x: e.clientX, y: e.clientY };
                  setActive(i);
                }}
                onClick={() => execute(i)}>
                <span>{cmd.label}</span>{cmd.current && <span className="command-current-dot" aria-hidden="true" />}<code>{cmd.path}</code>
              </button></Fragment>)}
          </div>
          {!commands.length && <p role="status" className="py-3 text-body text-ink-soft">{t('No matching commands')}</p>}
        </DialogShell>
      )}
    </>
  );
}
