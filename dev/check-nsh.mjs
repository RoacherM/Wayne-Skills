// Requires nsh on PATH or a CLI path as the first argument. Set NSH_TSC for an offline check.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readManifest, REPO } from '../bin/wayne-skills.js';

const cli = process.argv[2] ? resolve(process.argv[2]) : 'nsh';
const { guides } = readManifest();
const readGuide = (name) => readFileSync(join(REPO, guides[name]), 'utf8');
const sources = [...readGuide('nsh').matchAll(/^`(App(?:\.test)?\.tsx)`\n\n```tsx\n([\s\S]*?)^```$/gm)];
assert.deepEqual(sources.map(([, file]) => file), ['App.tsx', 'App.test.tsx']);
const settings = JSON.parse(readGuide('nsh-design-guides').match(/^```json\n([\s\S]*?)^```$/m)[1]);

const root = mkdtempSync(join(tmpdir(), 'wayne-nsh-'));
const home = join(root, 'home');
const app = join(root, 'demo');
const run = (cwd, ...args) => execFileSync(cli, args, {
  cwd, stdio: 'inherit', env: { ...process.env, HOME: home, NSH_NO_UPDATE_CHECK: '1' },
});

try {
  mkdirSync(home);
  run(root, '--version');
  run(root, 'init', 'demo', '--template', 'ts');
  for (const [, file, source] of sources) writeFileSync(join(app, file), source);
  const path = join(app, 'nsh.json');
  const config = JSON.parse(readFileSync(path, 'utf8'));
  writeFileSync(path, JSON.stringify({ ...config, ...settings }, null, 2));
  for (const step of ['check', 'build', 'test']) run(app, step);
} finally {
  rmSync(root, { recursive: true, force: true });
}
