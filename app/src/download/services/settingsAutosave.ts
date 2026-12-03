import { useStore as useDownloadStore } from '../store/useStore';
import { loadDownloadSettings, saveDownloadSettings } from './settingsService';

const SAVE_DEBOUNCE_MS = 300;

/** Restore preferences once at startup and persist edits after the burst settles. */
export function initDownloadSettings(): void {
  const restored = loadDownloadSettings();
  if (restored) {
    useDownloadStore.setState({
      settings: restored.settings,
      clipboardSuggest: restored.clipboardSuggest,
    });
  }

  let timer: number | null = null;
  useDownloadStore.subscribe((state, previous) => {
    if (
      state.settings === previous.settings &&
      state.clipboardSuggest === previous.clipboardSuggest
    ) {
      return;
    }
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      const latest = useDownloadStore.getState();
      // `saveDownloadSettings` trả false khi storage bị chặn — thiết lập vẫn sống trong phiên,
      // mất ưu tiên không đáng làm gì ồn ào (cùng thái độ với bên Cut).
      saveDownloadSettings({
        settings: latest.settings,
        clipboardSuggest: latest.clipboardSuggest,
      });
    }, SAVE_DEBOUNCE_MS);
  });
}
