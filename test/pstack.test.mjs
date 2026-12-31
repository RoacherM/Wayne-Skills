import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync,
  rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { readManifest, REPO } from '../bin/wayne-skills.js';

const commands = [
  'reframe', 'sharpen', 'architect', 'in-your-own-words',
  'how', 'why', 'teach', 'no-prose',
  'bro', 'ketchup', 'technical-writing', 'unslop',
];
const internal = [
  'arena', 'principle-encode-lessons-in-structure', 'principle-laziness-protocol', 'principle-prove-it-works',
  'principle-redesign-from-first-principles', 'principle-separate-before-serializing-shared-state',
];
const read = (file) => readFileSync(file, 'utf8');

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'wayne-pstack-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const remote = join(home, 'plugins');
  const plugin = join(remote, 'pstack');
  const current = join(home, '.cache/wayne-skills/pstack/current');
  const env = {
    ...process.env, HOME: home, GIT_CONFIG_GLOBAL: join(home, '.gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_ALLOW_PROTOCOL: 'file', PATH: `${home}:${process.env.PATH}`,
  };
  const git = (...args) => execFileSync('git', args, { cwd: remote, env, encoding: 'utf8' }).trim();
  const write = (file, text) => {
    mkdirSync(dirname(join(plugin, file)), { recursive: true });
    writeFileSync(join(plugin, file), text);
  };
  const commit = () => {
    git('add', '-A');
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.org', 'commit', '-qm', 'upstream');
    return git('rev-parse', 'HEAD');
  };
  const cli = (...args) => spawnSync(process.execPath, [join(REPO, 'bin/wayne-skills.js'), ...args], { env, encoding: 'utf8' });
  const run = (...args) => {
    const result = cli(...args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  mkdirSync(remote);
  mkdirSync(join(home, '.claude'));
  for (const entry of Object.values(readManifest().remote ?? {}).flat()) {
    const name = typeof entry === 'string' ? entry : entry.as;
    const dir = join(home, '.agents/skills', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: Fixture\n---\n`);
  }
  writeFileSync(join(home, 'npx'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  git('init', '-q', '-b', 'main');
  git('config', '--global', `url.${remote}.insteadOf`, 'https://github.com/cursor/plugins.git');
  write('LICENSE', 'MIT');
  write('.cursor-plugin/plugin.json', JSON.stringify({ name: 'pstack', version: '1.2.3' }));
  for (const name of [...commands, ...internal, 'swarm']) {
    write(`skills/${name}/SKILL.md`, `---\nname: ${name}\ndescription: Fixture\n---\n\n# ${name}\n`);
  }
  write('skills/poteto-mode/SKILL.md', '## Rules\nprivate\n## Subagents\nRunner selection\n## Other\nprivate\n');
  write('skills/poteto-mode/playbooks/eval.md', '### Eval\nFollow the **arena** skill.\n');
  const append = (name, text) => {
    const file = `skills/${name}/SKILL.md`;
    write(file, read(join(plugin, file)) + text);
  };
  append('ketchup', '[bro](../bro/SKILL.md)');
  append('no-prose', '[Eval](../poteto-mode/playbooks/eval.md) of the **poteto-mode** skill.');
  append('architect', 'Use the **arena** skill.');
  append('arena', 'Per the **prove-it-works** principle skill.');
  write('../harness/pstack/claude-code/skills/how/SKILL.md', 'different copy');
  const initial = commit();
  return { home, remote, plugin, current, initial, write, append, commit, cli, run };
}

test('sync installs one explicit entry and the complete, private upstream selection at one revision', (t) => {
  const { home, plugin, current, initial, run } = fixture(t);
  const installed = run('sync');
  assert.ok(installed.includes(`pstack 1.2.3 (${initial.slice(0, 7)})`));
  assert.match(installed, /\+reframe/);
  const entry = join(home, '.agents/skills/pstack');
  assert.equal(realpathSync(entry), realpathSync(join(REPO, 'skills/pstack')));
  assert.equal(realpathSync(join(home, '.claude/skills/pstack')), realpathSync(entry));
  const metadata = JSON.parse(read(join(current, 'source.json')));
  assert.equal(metadata.commit, initial);
  assert.equal(metadata.version, '1.2.3');
  assert.deepEqual(readdirSync(current).sort(), ['LICENSE', 'skills', 'source.json']);
  assert.equal(read(join(current, 'LICENSE')), 'MIT');
  const skills = join(current, 'skills');
  assert.deepEqual(readdirSync(skills).sort(), [...commands, ...internal, 'poteto-mode'].sort());
  for (const name of [...commands, ...internal]) {
    const file = `skills/${name}/SKILL.md`;
    assert.equal(read(join(current, file)), read(join(plugin, file)));
    for (const root of ['.agents', '.claude']) assert.ok(!existsSync(join(home, root, 'skills', name)));
  }
  assert.equal(read(join(skills, 'poteto-mode/playbooks/eval.md')), read(join(plugin, 'skills/poteto-mode/playbooks/eval.md')));
  assert.match(read(join(skills, 'poteto-mode/subagents.md')), /Runner selection/);
  assert.doesNotMatch(read(join(skills, 'poteto-mode/subagents.md')), /private/);
  assert.ok(!existsSync(join(skills, 'poteto-mode/SKILL.md')));
  assert.ok(!existsSync(join(current, '.git')));
  const examples = JSON.parse(read(join(entry, 'evals/evals.json')));
  assert.deepEqual(examples.filter(({ id }) => commands.includes(id)).map(({ id }) => id), commands);
  const guide = read(join(entry, 'SKILL.md'));
  assert.deepEqual([...guide.matchAll(/^\| `([a-z-]+)` \|/gm)].map((m) => m[1]), commands);
});

test('sync ignores sibling plugins, repairs lost files, and both update routes follow the actual source', (t) => {
  const { current, write, append, commit, run } = fixture(t);
  run('sync');
  const first = readlinkSync(current);
  write('../other-plugin/README.md', 'new');
  commit();
  run('sync');
  assert.equal(readlinkSync(current), first);
  const doc = join(current, 'skills/how/SKILL.md');
  rmSync(doc);
  run('sync');
  assert.match(read(doc), /# how/);
  const repaired = realpathSync(current);
  append('how', 'new behavior');
  const revision = commit();
  run('update', 'other');
  assert.doesNotMatch(read(doc), /new behavior/);
  assert.match(run('update', 'pstack'), /~how/);
  assert.ok(!existsSync(repaired), 'the superseded, valid snapshot is removed');
  assert.match(read(doc), /new behavior/);
  assert.equal(JSON.parse(read(join(current, 'source.json'))).commit, revision);
  append('how', ' again');
  commit();
  run('update');
  assert.match(read(doc), /new behavior again/);
  append('how', ' on sync');
  commit();
  run('sync');
  assert.match(read(doc), /again on sync/);
});

test('a stray and a stale lock cannot redirect a targeted refresh into a global skill installation', (t) => {
  const { home, current, run } = fixture(t);
  run('sync');
  const skills = join(home, '.agents/skills');
  const manual = join(skills, 'manual');
  mkdirSync(manual);
  const lock = join(home, '.agents/.skill-lock.json');
  const entry = { sourceType: 'github', source: 'unrelated/repository' };
  writeFileSync(lock, JSON.stringify({ skills: { pstack: entry, bro: entry } }));
  assert.match(run('sync', '--prune'), /清单外 1 个（没动）：manual/);
  assert.ok(existsSync(manual));
  assert.doesNotMatch(run('sync'), /清单外/);
  assert.deepEqual(JSON.parse(read(lock)).skills, { bro: entry });
  assert.match(run('update', 'pstack'), /已是最新/);
  assert.match(run('update'), /已是最新/);
  assert.ok(!existsSync(join(skills, 'bro')));
  assert.ok(existsSync(join(current, 'skills/bro/SKILL.md')));
});

test('rejects broken or expanded dependencies and keeps the working snapshot through failed and offline updates', (t) => {
  const { remote, plugin, current, write, append, commit, cli, run } = fixture(t);
  run('sync');
  const first = readlinkSync(current);
  const original = read(join(current, 'skills/bro/SKILL.md'));
  const broken = (cause) => {
    commit();
    const result = cli('update', 'pstack');
    assert.equal(result.status, 1);
    assert.match(result.stderr, cause);
    assert.equal(readlinkSync(current), first);
    assert.equal(read(join(current, 'skills/bro/SKILL.md')), original);
  };
  append('bro', '[new](../swarm/SKILL.md)');
  broken(/swarm/);
  write('skills/bro/SKILL.md', original + 'Use the **swarm** skill.');
  broken(/swarm/);
  write('skills/bro/SKILL.md', original + 'Follow the **poteto-mode** skill.');
  broken(/poteto-mode/);
  write('skills/bro/SKILL.md', '---\nname: bro\ndescription: test\n---\n');
  broken(/缺正文/);
  write('skills/bro/SKILL.md', '');
  broken(/为空/);
  write('skills/bro/SKILL.md', original.replace('name: bro', 'name: other'));
  broken(/bro/);
  rmSync(join(plugin, 'skills/bro/SKILL.md'));
  symlinkSync('../how/SKILL.md', join(plugin, 'skills/bro/SKILL.md'));
  broken(/bro/);
  rmSync(join(plugin, 'skills/bro/SKILL.md'));
  broken(/bro/);
  renameSync(remote, remote + '-offline');
  assert.match(run('sync'), /保留.*1\.2\.3/);
  assert.equal(readlinkSync(current), first);
  assert.equal(cli('update', 'pstack').status, 1);
});

test('repairs a modified copy and rejects a wrong plugin or malformed version', (t) => {
  const { current, write, commit, cli, run } = fixture(t);
  run('sync');
  const bro = join(current, 'skills/bro/SKILL.md');
  const original = read(bro);
  writeFileSync(bro, original + 'local edit');
  run('sync');
  assert.equal(read(bro), original);
  const installed = readlinkSync(current);
  for (const meta of [{ name: 'other', version: '1.2.3' }, { name: 'pstack', version: 'next' }]) {
    write('.cursor-plugin/plugin.json', JSON.stringify(meta));
    commit();
    const result = cli('update', 'pstack');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /版本无效/);
    assert.equal(readlinkSync(current), installed);
  }
});

test('sync refuses to replace an unrelated cache directory or redirect it via a foreign link', (t) => {
  const { home, current, cli } = fixture(t);
  mkdirSync(current, { recursive: true });
  writeFileSync(join(current, 'notes'), 'user');
  assert.equal(cli('sync').status, 1);
  const elsewhere = join(home, 'manual');
  renameSync(current, elsewhere);
  symlinkSync(elsewhere, current);
  assert.equal(cli('sync').status, 1);
  assert.equal(readlinkSync(current), elsewhere);
  assert.equal(read(join(elsewhere, 'notes')), 'user');
});

test('a failed first download does not expose a broken entry or activate an incomplete revision', (t) => {
  const { home, current, write, commit, cli } = fixture(t);
  write('skills/poteto-mode/SKILL.md', '## Removed');
  commit();
  const result = cli('sync');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Subagents/);
  assert.ok(!existsSync(current));
  assert.ok(!existsSync(join(home, '.agents/skills/pstack')));
});
