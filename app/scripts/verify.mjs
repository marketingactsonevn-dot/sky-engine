// A task chooses a scope explicitly so unrelated working-tree edits never widen a check.
import ts from 'typescript';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

import cut from './cut/checks.mjs';
import shared from './shell/checks.mjs';
import retouch from './retouch/checks.mjs';
import download from './download/checks.mjs';

const app = fileURLToPath(new URL('../', import.meta.url));
const { scripts } = JSON.parse(readFileSync(resolve(app, 'package.json'), 'utf8'));

// Each row names the implementation to open and the smallest relevant existing checks.
const areas = { cut, retouch, download, shared };

function validate(source, checks) {
  if (!existsSync(resolve(app, source))) throw new Error('Missing owner: ' + source);
  for (const name of checks) {
    if (!Object.hasOwn(scripts, name)) throw new Error('Missing npm script: ' + name);
  }
}

function list(area) {
  for (const [name, features] of Object.entries(areas)) {
    if (area && area !== name) continue;
    for (const [feature, [source, ...checks]] of Object.entries(features)) {
      validate(source, checks);
      console.log(`${(name + ' ' + feature).padEnd(23)} ${source}  →  ${checks.join(', ')}`);
    }
  }
}

// Find leaf tests importing an unmapped implementation. Aggregate npm scripts are never candidates.
function directChecks(path) {
  const found = [];
  for (const [name, command] of Object.entries(scripts)) {
    if (!name.startsWith('check:') || /&&|\|\|/.test(command)) continue;
    const tests = command.match(/(?:^|\s)(scripts\/[\w./-]+\.(?:tsx?|mjs|js))(?=\s|$)/g);
    const leaf = tests?.at(-1)?.trim();
    if (!leaf || !existsSync(resolve(app, leaf))) continue;
    const source = resolve(app, leaf);
    const body = readFileSync(source, 'utf8');
    const basename = path.split(sep).at(-1).replace(/\.[^.]+$/, '');
    if (!body.includes(basename) && basename !== 'index') continue;
    const tree = ts.createSourceFile(source, body, ts.ScriptTarget.Latest);
    function importsFile(node) {
      const module = ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
        ? node.moduleSpecifier
        : ts.isCallExpression(node) && /^(?:import|require|[\w.]+\.ssrLoadModule)$/.test(node.expression.getText(tree))
          ? node.arguments[0] : undefined;
      if (module && ts.isStringLiteralLike(module)) {
        const spec = module.text;
        if (spec.startsWith('.') || spec.startsWith('/src/')) {
          const file = spec.startsWith('/src/') ? resolve(app, '.' + spec) : resolve(dirname(source), spec);
          if ([file, file + '.ts', file + '.tsx', resolve(file, 'index.ts'), resolve(file, 'index.tsx')].includes(path)) return true;
        }
      }
      return ts.forEachChild(node, importsFile);
    }
    if (importsFile(tree)) found.push(name);
  }
  return found;
}

function forFile(input) {
  // Accept paths from app/, repository paths copied from Git, and absolute paths.
  const base = input.startsWith('app/') || /^(docs|engine)\//.test(input) ? resolve(app, '..') : app;
  const path = resolve(base, input);
  if (!existsSync(path)) throw new Error('File or directory does not exist: ' + input);
  const matches = [];
  for (const [area, features] of Object.entries(areas)) {
    for (const [feature, [source]] of Object.entries(features)) {
      const rest = relative(resolve(app, source), path);
      if (rest !== '..' && !rest.startsWith('..' + sep) && !isAbsolute(rest)) {
        matches.push({ area, feature, depth: resolve(app, source).length });
      }
    }
  }
  const match = matches.sort((a, b) => b.depth - a.depth)[0];
  if (match) return match;
  const checks = directChecks(path);
  if (checks.length) {
    console.log('Chọn phép kiểm theo hành vi đang sửa:\n' + checks.map(name => '  npm run ' + name).join('\n'));
    process.exitCode = 2;
    return {};
  }
  const scope = /^(?:src|scripts)\/(cut|retouch|download)\//.exec(relative(app, path))?.[1];
  throw new Error('Chưa có phép kiểm trực tiếp cho ' + input + '. ' + (scope ? 'Tra npm run verify -- ' + scope : 'Tra npm run verify -- --list') + '.');
}

let [area, feature, ...extra] = process.argv.slice(2);
if (area === '--file' && feature && !extra.length) {
  try {
    const result = forFile(feature);
    if (!result.area) {
      process.exit(process.exitCode ?? 0);
    }
    ({ area, feature } = result);
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
}
if (!area || area === '--help') {
  console.log('npm run verify -- <cut|retouch|download|shared> [function]\nOmit the function to list its checks. For a mapped path: npm run verify -- --file <path>.');
} else if (area === '--list' && !feature) {
  list();
} else if (!Object.hasOwn(areas, area) || extra.length || (feature && !Object.hasOwn(areas[area], feature))) {
  console.error('Unknown scope. Use npm run verify -- --list.');
  process.exitCode = 2;
} else if (!feature) {
  list(area);
} else {
  const [source, ...checks] = areas[area][feature];
  validate(source, checks);
  runChecks(checks, area + ' / ' + feature);
}

function runChecks(checks, label) {
  for (const name of checks) {
    console.log(`• ${label} — ${name}`);
    const npm = process.env.npm_execpath;
    const command = npm ? [process.execPath, npm] : ['npm'];
    const [program, ...args] = command;
    const result = spawnSync(program, [...args, 'run', '--silent', name], {
      cwd: app, stdio: 'inherit',
    });
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      break;
    }
  }
}
