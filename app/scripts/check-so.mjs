// Validate local navigation and runnable commands. Test results belong to the run that measured them.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const docs = join(root, 'docs');
const { scripts } = JSON.parse(readFileSync(join(root, 'app/package.json'), 'utf8'));
const files = ['AGENTS.md', 'README.md', 'releases/README.md',
  ...readdirSync(docs).filter((file) => file.endsWith('.md')).map((file) => 'docs/' + file)];
const errors = [];
for (const file of files) {
  const body = readFileSync(join(root, file), 'utf8');
  for (const match of body.matchAll(/\[[^\]\n]*\]\((?:<([^>]+)>|([^()\s]+))\)/g)) {
    const target = (match[1] ?? match[2]).split('#')[0];
    if (target && !/^[a-z]+:/i.test(target) && !existsSync(resolve(root, dirname(file), decodeURI(target)))) {
      errors.push(file + ' → ' + target);
    }
  }
  for (const [, name] of body.matchAll(/\bnpm run (?!<)([\w-]+(?::[\w-]+)*)/g)) {
    if (!Object.hasOwn(scripts, name)) errors.push(file + ' → npm run ' + name);
  }
}
if (errors.length) {
  console.error([...new Set(errors)].join('\n'));
  process.exitCode = 1;
} else console.log('✓ Local documentation links and npm commands resolve.');
