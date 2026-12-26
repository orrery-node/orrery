// When each page last changed, from git: node scripts/changed.mjs > src/data/changed.ts
//   --check: says which pages have a newer commit than that file knows, and exits 1.
// A page is its folder and the modules at most two other pages also use (/compare and what is under it are one there),
// and for the changelog its list. What every page shares (the menu, the brand) is not a change to any of them. The sitemap
// gives these times, and search engines are told of what they show as new.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..'), SRC = join(WEB, 'src'), APP = join(SRC, 'app');
const git = (...a) => execFileSync('git', ['-C', WEB, ...a], { encoding: 'utf8' }).trim();
const paths = [...readFileSync(join(SRC, 'lib/pages.ts'), 'utf8').matchAll(/\{ path: '([^']+)'/g)].map((m) => m[1]);

const found = (at) => ['', '.ts', '.tsx', '.json', '/index.ts', '/index.tsx'].map((x) => at + x).find((f) => existsSync(f) && statSync(f).isFile()) ?? null;
const uses = (file) => (/\.tsx?$/.test(file) ? [...readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map((m) => m[1])
  .map((x) => (x.startsWith('@/') ? found(join(SRC, x.slice(2))) : x.startsWith('.') ? found(join(dirname(file), x)) : null)).filter(Boolean) : []);
const own = (path) => readdirSync(join(APP, path), { withFileTypes: true }).flatMap((f) => (
  f.isFile() ? (path !== '/' || f.name === 'page.tsx' ? [join(APP, path, f.name)] : [])
    // One page for each of many things is part of the page that lists them.
    : path !== '/' && f.name.startsWith('[') ? readdirSync(join(APP, path, f.name)).map((x) => join(APP, path, f.name, x)) : []));

const reached = new Map(paths.map((p) => {
  const all = new Set(own(p));
  for (const f of all) for (const u of uses(f)) all.add(u);
  return [p, all];
}));
const by = (file) => new Set(paths.filter((p) => reached.get(p).has(file)).map((p) => p.split('/')[1])).size;
const newest = (path) => {
  const files = [...reached.get(path)].filter((f) => (by(f) <= 3 || (path === '/changelog' && f.endsWith('/data/changelog.ts'))) && !f.endsWith('/data/changed.ts')).map((f) => relative(WEB, f));
  // Not committed yet is changed now.
  const at = git('status', '--porcelain', '--', ...files) ? new Date() : new Date(git('log', '-1', '--format=%cI', '--', ...files));
  return `${at.toISOString().slice(0, 16)}Z`;
};
const now = Object.fromEntries(paths.map((p) => [p, newest(p)]));

if (process.argv.includes('--check')) {
  const text = existsSync(join(SRC, 'data/changed.ts')) ? readFileSync(join(SRC, 'data/changed.ts'), 'utf8') : '';
  // The file is written a little before the commit it goes into.
  const old = paths.filter((p) => Date.parse(now[p]) - (Date.parse(new RegExp(`'${p}': '([^']+)'`).exec(text)?.[1] ?? '') || 0) > 3_600_000);
  if (old.length) console.log(`changed since: ${old.join(' ')}\ncd web && node scripts/changed.mjs > src/data/changed.ts`);
  process.exit(old.length ? 1 : 0);
}
console.log(`// Written by scripts/changed.mjs from git: when each page last changed.
export const CHANGED: Record<string, string> = {
${paths.map((p) => `  '${p}': '${now[p]}',`).join('\n')}
};`);
