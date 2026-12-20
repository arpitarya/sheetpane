// Sets one version on every package under packages/ (lockstep, SR-LAW-8). Usage: node scripts/release.mjs 1.2.3
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const v = process.argv[2];
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(v ?? '')) { console.error('usage: release.mjs <semver>'); process.exit(1); }
const root = new URL('..', import.meta.url).pathname;
for (const dir of readdirSync(join(root, 'packages'))) {
  const f = join(root, 'packages', dir, 'package.json');
  let text;
  try { text = readFileSync(f, 'utf8'); } catch { continue; } // no package.json: not a package (read once, no exists-then-read race)
  const p = JSON.parse(text); p.version = v;
  writeFileSync(f, JSON.stringify(p, null, 2) + '\n');
  console.log(`${p.name} → ${v}`);
}
// the StackBlitz starters name the new version and their links the new tag (W-44)
execFileSync('node', [join(root, 'scripts/build-starters.mjs')], { stdio: 'inherit' });
// the Claude Code plugin carries @sheetpane/skills' version (W-45)
execFileSync('node', [join(root, 'scripts/build-plugin.mjs')], { stdio: 'inherit' });
// llms.txt pins its links to the release tag: rewrite it for the new version, last — it inlines the rest (W-38)
execFileSync('node', [join(root, 'scripts/build-llms.mjs')], { stdio: 'inherit' });
