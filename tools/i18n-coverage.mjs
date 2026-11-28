// Coverage: which English strings wrapped in the battle screen / panels / front pages still have no Chinese.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// Run from the repository root: node tools/i18n-coverage.mjs
const ROOT = process.env.OPENASL_ROOT ?? process.cwd();
const SRC = join(ROOT, 'apps/web/src');

function walk(dir, acc = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (e.name.endsWith('.tsx')) acc.push(p);
  }
  return acc;
}

const files = [
  { file: join(SRC, 'GameScreen.tsx'), area: 'game' },
  ...readdirSync(join(SRC, 'panels'))
    .filter((f) => f.endsWith('.tsx') || f === 'chartData.ts')
    .map((f) => ({ file: join(SRC, 'panels', f), area: 'panels' })),
  ...walk(join(SRC, 'pages')).map((f) => ({ file: f, area: 'pages' })),
  ...['lobby', 'lobby-v2', 'match'].flatMap((dir) => walk(join(SRC, dir)).map((f) => ({ file: f, area: 'lobby' }))),
];

const unescape = (s) => s.replace(/\\(.)/g, (m, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));

const used = { game: new Map(), panels: new Map(), pages: new Map(), lobby: new Map() };
for (const { file, area } of files) {
  const src = readFileSync(file, 'utf8');
  for (const m of src.matchAll(/(?<![A-Za-z0-9_$.])bi\('((?:[^'\\]|\\.)*)'\)/g)) {
    const k = unescape(m[1]);
    used[area].set(k, (used[area].get(k) ?? 0) + 1);
  }
  for (const m of src.matchAll(/(?<![A-Za-z0-9_$.])biT\('((?:[^'\\]|\\.)*)'/g)) {
    const k = unescape(m[1]);
    used[area].set(k, (used[area].get(k) ?? 0) + 1);
  }
}

const load = (p) => import('file:///' + p.replace(/\\/g, '/'));
const dicts = {
  game: await load(join(SRC, 'i18n/zh.game.ts')),
  panels: await load(join(SRC, 'i18n/zh.panels.ts')),
  pages: await load(join(SRC, 'i18n/zh.pages.ts')),
  lobby: await load(join(SRC, 'i18n/zh.lobby.ts')),
};
const ENTRY = {
  game: ['GAME_ZH', 'GAME_TPL_ZH'],
  panels: ['PANELS_ZH', 'PANELS_TPL_ZH'],
  pages: ['PAGES_ZH', 'PAGES_TPL_ZH'],
  lobby: ['LOBBY_ZH', 'LOBBY_TPL_ZH'],
};

const report = {};
// `bi()` merges every dictionary, so a key counts as translated if it is in ANY of them.
const merged = new Set();
for (const area of Object.keys(ENTRY)) {
  for (const name of ENTRY[area]) for (const k of Object.keys(dicts[area][name] ?? {})) merged.add(k);
}
for (const area of Object.keys(ENTRY)) {
  const own = new Set();
  for (const name of ENTRY[area]) for (const k of Object.keys(dicts[area][name] ?? {})) own.add(k);
  const need = [...used[area].keys()];
  const missing = need.filter((k) => !merged.has(k));
  const unused = [...own].filter((k) => !used[area].has(k));
  report[area] = { wrapped: need.length, translated: need.length - missing.length, missing: missing.length, unusedEntries: unused.length };
  writeFileSync(`D:/AI_workspace/21_openASL/.estimate/tasks/${area}.missing.json`, JSON.stringify(missing, null, 1));
  const missingWords = missing.reduce((a, k) => a + (k.match(/[A-Za-z][A-Za-z'-]*/g) ?? []).length, 0);
  console.log(area, JSON.stringify(report[area]), 'missingWords=' + missingWords);
  for (const k of missing.slice(0, 10)) console.log('   -', JSON.stringify(k).slice(0, 130));
}
writeFileSync('D:/AI_workspace/21_openASL/.estimate/coverage.json', JSON.stringify(report, null, 1));
