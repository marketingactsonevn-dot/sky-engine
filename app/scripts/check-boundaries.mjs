import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const src = fileURLToPath(new URL('../src/', import.meta.url));
const owner = (p) => /^(cut|download|retouch)\//.exec(p)?.[1]
  ?? (/^components\/(album|canvas|design|panels)\//.test(p) ? 'retouch' : null);
// Photo tools still under legacy root folders have the same owner as retouch/.
const isPhotoInternal = (path) => (/^store\//.test(path) && !['store/useStore', 'store/useScopeStore'].includes(path))
  || /^hooks\/useShortcuts$/.test(path);
const failures = [];
function walk(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) { walk(path); continue; }
    if (!/\.tsx?$/.test(item.name)) continue;
    const file = relative(src, path).split(sep).join('/');
    const from = owner(file);
    const sharedUi = /^components\/(ui|scope)\//.test(file);
    const core = /^(cut|download)\/core\//.test(file);
    if (!from && !sharedUi) continue;
    const { importedFiles } = ts.preProcessFile(readFileSync(path, 'utf8'), true, true);
    for (const { fileName } of importedFiles) {
      if (core && /^(?:react|react-dom|zustand|@tauri-apps)(?:$|\/)/.test(fileName)) {
        failures.push(file + ' → ' + fileName);
      }
      if (!fileName.startsWith('.')) continue;
      const target = relative(src, resolve(dir, fileName)).split(sep).join('/').replace(/\.[cm]?[jt]sx?$/, '');
      const to = owner(target);
      const importsView = core && (/^(cut|download)\/(components|hooks)\//.test(target)
        || /^(components|hooks|shell)\//.test(target)
        || /^(cut|download)\/(workspace|CutWorkspace|DownloadWorkspace|host)$/.test(target));
      const mediaWorkspace = from === 'cut' || from === 'download';
      const photoLeak = (mediaWorkspace || sharedUi) && isPhotoInternal(target);
      const hostStoreLeak = mediaWorkspace && target === 'store/useStore'
        && !file.startsWith('cut/tukiem/');
      if ((to && to !== from) || importsView || photoLeak || hostStoreLeak) failures.push(file + ' → ' + target);
    }
  }
}
walk(src);
if (failures.length) {
  console.error('Workspace and core import violations:\n' + failures.join('\n'));
  process.exitCode = 1;
} else console.log('✓ Workspace imports are isolated.');
