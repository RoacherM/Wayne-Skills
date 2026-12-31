import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { installedAgents, LINKED_AGENTS, linkSkill, main, readManifest, REPO, strays, sync } from '../bin/wayne-skills.js';

const fresh = () => mkdtempSync(join(tmpdir(), 'wayne-skills-'));
const antigravity = LINKED_AGENTS.find((a) => a.id === 'antigravity');

test('only agents whose home exists are targeted, so no directory is created for the rest', () => {
  const home = fresh();
  mkdirSync(join(home, '.claude'));
  assert.deepEqual(installedAgents(home).map((a) => a.id), ['claude-code']);
  assert.ok(!existsSync(join(home, '.gemini')));
});

test('Antigravity gets a relative link into ~/.agents/skills that resolves', () => {
  const home = fresh();
  mkdirSync(join(home, '.gemini/antigravity'), { recursive: true });
  mkdirSync(join(home, '.agents/skills/demo'), { recursive: true });
  writeFileSync(join(home, '.agents/skills/demo/SKILL.md'), 'x');
  assert.deepEqual(installedAgents(home).map((a) => a.id), ['antigravity']);

  linkSkill(home, antigravity, 'demo');
  linkSkill(home, antigravity, 'demo');
  assert.equal(readlinkSync(join(home, '.gemini/config/skills/demo')), '../../../.agents/skills/demo');
  assert.ok(existsSync(join(home, '.gemini/config/skills/demo/SKILL.md')));
});

test('a real directory in the agent skills dir is left alone', () => {
  const home = fresh();
  mkdirSync(join(home, '.gemini/config/skills/demo'), { recursive: true });
  writeFileSync(join(home, '.gemini/config/skills/demo/SKILL.md'), 'mine');
  assert.match(linkSkill(home, antigravity, 'demo'), /没动/);
  assert.ok(existsSync(join(home, '.gemini/config/skills/demo/SKILL.md')));
});

const skill = (dir, text = 'x') => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), text);
};

const fakeInstaller = (home) => (source, names, alias) => {
  for (const name of names) skill(join(home, '.agents/skills', alias ?? name), source);
};

test('sync replaces a copy with a link to the repo, moves the copy to backup, and links Claude Code', () => {
  const home = fresh();
  const repo = fresh();
  mkdirSync(join(home, '.claude'));
  skill(join(repo, 'skills/demo'), 'repo');
  skill(join(home, '.agents/skills/demo'), 'old copy');
  const now = new Date('2026-11-05T12:00:00Z');

  sync(home, { links: { demo: 'skills/demo' } }, { repo, now });
  assert.equal(readlinkSync(join(home, '.agents/skills/demo')), join(repo, 'skills/demo'));
  assert.equal(readFileSync(join(home, '.claude/skills/demo/SKILL.md'), 'utf8'), 'repo');
  assert.equal(readFileSync(join(home, '.agents/backup/sync-20261105-120000/demo/SKILL.md'), 'utf8'), 'old copy');
  assert.deepEqual(sync(home, { links: { demo: 'skills/demo' } }, { repo, now }), [], 'second run changes nothing');
});

test('sync installs only missing remote skills and only reports missing external ones', () => {
  const home = fresh();
  skill(join(home, '.agents/skills/have'));
  const calls = [];
  const log = sync(home, { remote: { 'o/r': ['have', 'need'] }, external: { ext: 'ext install' } }, {
    repo: fresh(),
    installRemote: (src, names) => calls.push([src, names]),
  });
  assert.deepEqual(calls, [['o/r', ['need']]]);
  assert.ok(log.includes('缺 ext：跑 ext install'));
});

test('sync --prune removes what the manifest does not list, keeps dotfiles, and trims the lock', () => {
  const home = fresh();
  mkdirSync(join(home, '.claude'));
  skill(join(home, '.agents/skills/keep'));
  skill(join(home, '.agents/skills/gone'));
  writeFileSync(join(home, '.agents/skills/.hidden'), '');
  writeFileSync(join(home, '.agents/.skill-lock.json'), JSON.stringify({ version: 3, skills: { keep: {}, gone: {}, stale: {} } }));
  sync(home, { remote: { 'o/r': ['keep'] } }, { repo: fresh(), prune: true, installRemote: () => assert.fail('nothing missing') });

  assert.deepEqual(readdirSync(join(home, '.agents/skills')).sort(), ['.hidden', 'keep']);
  assert.deepEqual(readdirSync(join(home, '.claude/skills')), ['keep']);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(home, '.agents/.skill-lock.json'), 'utf8')).skills), ['keep']);
});

test('ordinary sync keeps remote aliases and unrelated lock entries, dropping only linked and external ones', () => {
  const home = fresh();
  const lock = join(home, '.agents/.skill-lock.json');
  const alias = { source: 'anthropics/skills', skillName: 'skill-creator' };
  const keep = { 'skill-forge': alias, 'other-tool': { source: 'other/repo' } };
  for (const name of Object.keys(keep)) skill(join(home, '.agents/skills', name));
  writeFileSync(lock, JSON.stringify({ version: 3, skills: { ...keep, 'ub-mode': {}, 'ego-browser': {} } }));
  const manifest = {
    ...readManifest(),
    remote: { 'anthropics/skills': [{ name: 'skill-creator', as: 'skill-forge' }] },
  };
  sync(home, manifest, { installRemote: fakeInstaller(home) });
  assert.deepEqual(JSON.parse(readFileSync(lock, 'utf8')).skills, keep);
});

test('the repo manifest links pstack once alongside the six core skills and keeps skill-forge, lark skills remote and ego-browser external', () => {
  const manifest = readManifest();
  assert.deepEqual(Object.keys(manifest.links).sort(), ['collab', 'herdr', 'nowledge-mem', 'pstack', 'terminal-diagrams', 'ub-mode', 'vibe-coding']);
  assert.deepEqual(manifest.remote, {
    'anthropics/skills': [{ name: 'skill-creator', as: 'skill-forge' }],
    'https://open.feishu.cn/lark-cli/skills/regular': ['lark-doc', 'lark-shared'],
  });
  assert.deepEqual(Object.keys(manifest.external).sort(), ['ego-browser']);
  for (const p of Object.values(manifest.links)) {
    if (!p.startsWith('~/')) assert.ok(existsSync(join(REPO, p, 'SKILL.md')), p);
  }
});

test('sync supports mixed local links and selective upstream remote picks', () => {
  const home = fresh();
  mkdirSync(join(home, '.claude'));
  const downloads = [];
  const manifest = {
    links: { pstack: 'skills/pstack' },
    remote: { 'https://github.com/cursor/plugins/tree/main/harness/pstack/claude-code/skills': ['bro'] },
  };
  sync(home, manifest, {
    installRemote: (source, names) => {
      if (source.includes('pstack')) downloads.push(...names);
    },
  });
  assert.deepEqual(downloads, ['bro']);
  assert.equal(readlinkSync(join(home, '.agents/skills/pstack')), join(REPO, 'skills/pstack'));
  const files = readdirSync(join(home, '.claude/skills/pstack'), { recursive: true });
  assert.deepEqual(files.filter((file) => file.endsWith('SKILL.md')), ['SKILL.md']);
});

test('sync repairs renamed remote skill links and leaves skill-creator to the Codex built-in', () => {
  const home = fresh();
  const name = 'skill-forge';
  const builtin = join(home, '.codex/skills/.system/skill-creator');
  const shared = join(home, '.agents/skills', name);
  skill(builtin, 'Codex');
  for (const agent of LINKED_AGENTS) {
    mkdirSync(join(home, agent.home), { recursive: true });
    linkSkill(home, agent, name);
    assert.ok(!existsSync(join(home, agent.skills, name, 'SKILL.md')));
  }
  const manifest = { remote: { 'anthropics/skills': [{ name: 'skill-creator', as: name }] } };
  const install = fakeInstaller(home);
  const installRemote = (source, names, alias) => {
    if (source === 'anthropics/skills') {
      assert.deepEqual(names, ['skill-creator']);
      assert.equal(alias, name);
    }
    install(source, names, alias);
  };
  sync(home, manifest, { installRemote });
  assert.ok(!strays(home, manifest).includes(name));
  const lock = join(home, '.agents/.skill-lock.json');
  const entry = { source: 'anthropics/skills', skillName: 'skill-creator' };
  writeFileSync(lock, JSON.stringify({ version: 3, skills: { [name]: entry, 'skill-creator': {} } }));
  sync(home, manifest, { prune: true, installRemote: () => assert.fail('already installed') });
  assert.deepEqual(JSON.parse(readFileSync(lock, 'utf8')).skills, { [name]: entry });
  assert.equal(readFileSync(join(shared, 'SKILL.md'), 'utf8'), 'anthropics/skills');
  assert.ok(!readdirSync(join(home, '.agents/skills')).includes('skill-creator'));
  for (const agent of LINKED_AGENTS) {
    assert.equal(readFileSync(join(home, agent.skills, name, 'SKILL.md'), 'utf8'), 'anthropics/skills');
    assert.ok(!readdirSync(join(home, agent.skills)).includes('skill-creator'));
  }
  assert.equal(readFileSync(join(builtin, 'SKILL.md'), 'utf8'), 'Codex');
});

test('update selects by local name and keeps renamed skills separate from ordinary batches', () => {
  const home = fresh();
  const source = { sourceType: 'github', source: 'anthropics/skills' };
  const skills = { 'skill-forge': { ...source, skillName: 'skill-creator' }, alpha: source, beta: source };
  for (const name of Object.keys(skills)) skill(join(home, '.agents/skills', name));
  writeFileSync(join(home, '.agents/.skill-lock.json'), JSON.stringify({ version: 3, skills }));
  writeFileSync(join(home, 'npx'), '#!/bin/sh\necho "$*"\n', { mode: 0o755 });
  const update = (...names) => {
    const result = spawnSync(process.execPath, [join(REPO, 'bin/wayne-skills.js'), 'update', ...names], {
      env: { ...process.env, HOME: home, PATH: home },
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim().split('\n').filter(Boolean).sort();
  };
  const renamed = '-y --no-audit skills add anthropics/skills -s skill-creator --rename skill-forge -g -y -a codex';
  assert.deepEqual(update('skill-forge'), [renamed]);
  assert.deepEqual(update('skill-creator'), []);
  assert.deepEqual(update(), ['-y --no-audit skills add anthropics/skills -s alpha -s beta -g -y -a codex', renamed]);
});

const nshGuides = {
  nsh: 'global/guides/nsh.md',
  'nsh-design-guides': 'global/guides/nsh-design-guides.md',
};

test('sync keeps NSH guides alongside the original entries and references, including after local edits', () => {
  const home = fresh();
  const repo = fresh();
  const names = ['nsh', 'nsh-design-guides'];
  const remote = { 'longbridge/nsh': names };
  const guides = nshGuides;
  mkdirSync(join(repo, 'global/guides'), { recursive: true });
  for (const name of names) writeFileSync(join(repo, guides[name]), `local ${name}`);
  const installRemote = (source, selected) => {
    assert.deepEqual(selected, names);
    fakeInstaller(home)(source, selected);
    const skills = Object.fromEntries(names.map(name => [name, { source, sourceType: 'github' }]));
    writeFileSync(join(home, '.agents/.skill-lock.json'), JSON.stringify({ version: 3, skills }));
    for (const name of names) writeFileSync(join(home, '.agents/skills', name, 'ref.md'), 'ref');
  };

  const run = () => sync(home, { remote, guides }, { repo, installRemote });
  assert.deepEqual(run().slice(-2), names.map(name => `${name} 已同步本地指南`));
  for (const name of names) {
    const dir = join(home, '.agents/skills', name);
    assert.equal(readFileSync(join(dir, 'SKILL.md'), 'utf8'), `local ${name}`);
    assert.equal(readFileSync(join(dir, 'upstream.md'), 'utf8'), 'longbridge/nsh');
    assert.equal(readFileSync(join(dir, 'ref.md'), 'utf8'), 'ref');
  }
  assert.deepEqual(run(), []);
  writeFileSync(join(repo, guides.nsh), 'revised');
  assert.deepEqual(run(), ['nsh 已同步本地指南']);
  assert.equal(readFileSync(join(home, '.agents/skills/nsh/SKILL.md'), 'utf8'), 'revised');
  assert.equal(readFileSync(join(home, '.agents/skills/nsh/upstream.md'), 'utf8'), 'longbridge/nsh');
  assert.deepEqual(run(), []);
});

test('sync leaves unrelated NSH copies and links alone even when the lock is stale', () => {
  const home = fresh();
  const repo = fresh();
  skill(join(repo, 'linked'), 'linked');
  sync(home, { links: { nsh: 'linked' } }, { repo });
  skill(join(home, '.agents/skills/nsh-design-guides'), 'unrelated');
  const skills = { nsh: { source: 'longbridge/nsh' }, 'nsh-design-guides': { source: 'someone/else' } };
  writeFileSync(join(home, '.agents/.skill-lock.json'), JSON.stringify({ version: 3, skills }));
  const guides = nshGuides;
  assert.deepEqual(sync(home, { remote: { 'longbridge/nsh': Object.keys(skills) }, guides }), []);
  assert.equal(readFileSync(join(repo, 'linked/SKILL.md'), 'utf8'), 'linked');
  assert.equal(readFileSync(join(home, '.agents/skills/nsh-design-guides/SKILL.md'), 'utf8'), 'unrelated');
});

test('a guide requires a declared remote name and a regular entry file', () => {
  const home = fresh();
  const root = join(home, '.agents/skills');
  const source = 'longbridge/nsh';
  const skills = { nsh: { source }, 'nsh-design-guides': { source } };
  skill(join(root, 'nsh-design-guides'), 'retired');
  mkdirSync(join(root, 'nsh'));
  skill(join(home, 'mine'), 'private');
  symlinkSync(join(home, 'mine/SKILL.md'), join(root, 'nsh/SKILL.md'));
  writeFileSync(join(home, '.agents/.skill-lock.json'), JSON.stringify({ version: 3, skills }));
  const guides = nshGuides;
  assert.deepEqual(sync(home, { remote: { [source]: ['nsh'] }, guides }), []);
  assert.equal(readFileSync(join(home, 'mine/SKILL.md'), 'utf8'), 'private');
  assert.equal(readFileSync(join(root, 'nsh-design-guides/SKILL.md'), 'utf8'), 'retired');
});

test('update restores a local guide after the CLI replaces the folder and leaves the other skill alone', () => {
  const home = fresh();
  const root = join(home, '.agents/skills');
  const names = ['nsh', 'nsh-design-guides'];
  const skills = Object.fromEntries(names.map(name => [name, { source: 'longbridge/nsh', sourceType: 'github' }]));
  for (const name of names) skill(join(root, name), 'previous');
  writeFileSync(join(home, '.agents/.skill-lock.json'), JSON.stringify({ version: 3, skills }));
  const manifest = { remote: { 'longbridge/nsh': names }, guides: nshGuides };
  const orig = process.env.PATH;
  writeFileSync(join(home, 'npx'), '#!/bin/sh\necho refreshed > "' + join(root, 'nsh/SKILL.md') + '"\n', { mode: 0o755 });
  const script = `
    import { update } from ${JSON.stringify(join(REPO, 'bin/wayne-skills.js'))};
    update(${JSON.stringify(home)}, ['nsh'], ${JSON.stringify(manifest)});
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    env: { ...process.env, HOME: home, PATH: `${home}:${orig}` },
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(root, 'nsh/SKILL.md'), 'utf8'), readFileSync(join(REPO, nshGuides.nsh), 'utf8'));
  assert.equal(readFileSync(join(root, 'nsh/upstream.md'), 'utf8'), 'refreshed\n');
  assert.equal(readFileSync(join(root, 'nsh-design-guides/SKILL.md'), 'utf8'), 'previous');
});

test('sync keeps external ego-browser while pruning retired skills from global discovery', () => {
  const home = fresh();
  const root = join(home, '.agents/skills');
  const claude = join(home, '.claude/skills');
  const manifest = readManifest();
  skill(join(root, 'ego-browser'), 'ego-browser');
  skill(join(claude, 'ego-browser'), 'local ego-browser copy');
  const retired = ['unslop-ui', 'herd', 'deslop', 'implicit-state-machines'];
  const legacyLinks = Object.fromEntries(retired.map((name) => [name, `skills/${name}`]));
  sync(home, { links: legacyLinks });
  for (const name of retired) assert.ok(existsSync(join(claude, name, 'SKILL.md')));
  const installRemote = fakeInstaller(home);
  sync(home, manifest, { prune: true, installRemote });
  sync(home, manifest, { installRemote });
  for (const dir of [root, claude]) {
    for (const name of retired) assert.ok(!readdirSync(dir).includes(name), name);
    for (const name of ['ego-browser', 'skill-forge', 'lark-doc', 'lark-shared', 'collab', 'herdr', 'pstack', 'vibe-coding', 'ub-mode', 'nowledge-mem', 'terminal-diagrams']) {
      assert.ok(existsSync(join(dir, name, 'SKILL.md')), name);
    }
  }
  assert.equal(readFileSync(join(claude, 'ego-browser/SKILL.md'), 'utf8'), 'local ego-browser copy');
});

test('sync fetches a files entry only when its destination is missing', () => {
  const home = fresh();
  const calls = [];
  const fetchFiles = (spec, dest) => {
    calls.push([spec, dest]);
    mkdirSync(dest, { recursive: true });
  };
  const manifest = { files: { '~/.agents/docs': 'o/r/docs' } };
  sync(home, manifest, { repo: fresh(), fetchFiles });
  sync(home, manifest, { repo: fresh(), fetchFiles });
  assert.deepEqual(calls, [['o/r/docs', join(home, '.agents/docs')]]);
});

test('strays lists skills outside the manifest without touching them, and main sync --prune reports them', () => {
  const home = fresh();
  const repo = fresh();
  mkdirSync(join(repo, 'global'), { recursive: true });
  writeFileSync(join(repo, 'global/skills.json'), JSON.stringify({ external: { keep: 'x' } }));
  skill(join(home, '.agents/skills/keep'));
  skill(join(home, '.agents/skills/other-tool'));
  assert.deepEqual(strays(home, { external: { keep: 'x' } }), ['other-tool']);
  main(['sync', '--prune'], { home, repo });
  assert.ok(existsSync(join(home, '.agents/skills/other-tool/SKILL.md')));
});

test('global/link.sh installs, refreshes and removes the same global instructions for all seven local clients', () => {
  const home = fresh();
  const linkSh = join(REPO, 'global/link.sh');
  const link = (...args) => {
    const res = spawnSync('bash', [linkSh, ...args], { encoding: 'utf8', env: { ...process.env, HOME: home } });
    assert.equal(res.status, 0, res.stderr);
  };
  link();
  const dest = join(home, '.agents/AGENTS.md');
  const memDest = join(home, '.agents/MEMORY.md');
  assert.ok(existsSync(dest));
  assert.ok(existsSync(memDest));
  assert.ok(existsSync(join(home, '.agents/corrections/README.md')));
  assert.ok(existsSync(join(home, '.agents/corrections/inbox')));
  assert.ok(existsSync(join(home, '.agents/corrections/promoted')));
  writeFileSync(join(home, '.agents/corrections/inbox/keep.md'), 'pending');
  const targets = [
    '.config/amp/AGENTS.md',
    '.claude/CLAUDE.md',
    '.codex/AGENTS.md',
    '.pi/agent/AGENTS.md',
    '.factory/AGENTS.md',
    '.grok/AGENTS.md',
    '.gemini/GEMINI.md',
  ];
  for (const rel of targets) {
    assert.equal(readlinkSync(join(home, rel)), dest);
  }
  writeFileSync(dest, 'old instructions');
  link();
  const source = readFileSync(join(REPO, 'global/AGENTS.md'), 'utf8');
  for (const rel of targets) {
    assert.equal(readFileSync(join(home, rel), 'utf8'), source);
  }
  link('--remove');
  assert.ok(!existsSync(dest));
  assert.ok(!existsSync(memDest));
  assert.ok(existsSync(join(home, '.agents/corrections/inbox/keep.md')));
  for (const rel of targets) {
    assert.equal(lstatSync(join(home, rel), { throwIfNoEntry: false }), undefined);
  }
});
