import { execFileSync } from 'node:child_process';
import { hash } from 'node:crypto';
import {
  lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, renameSync, rmdirSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { files, mode, runnerNotes, subagents, validate } from './selection.mjs';

const origin = 'https://github.com/cursor/plugins.git';
const metadata = '.cursor-plugin/plugin.json';
const read = (dir, path) => readFileSync(join(dir, path), 'utf8');

function git(cwd, ...args) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  // A calling hook may export its own working tree and index. Only touch our temporary clone.
  for (const key of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY']) delete env[key];
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd, encoding: 'utf8', stdio: 'pipe', timeout: 60000, env,
  }).trim();
}

function inspect(dir) {
  const hashes = {};
  for (const file of files) {
    if (!lstatSync(join(dir, file)).isFile()) throw new Error(`${file} 不是普通文件`);
    const text = read(dir, file);
    validate(file, text);
    hashes[file] = hash('sha256', text);
  }
  return hashes;
}

function cached(current) {
  const link = lstatSync(current, { throwIfNoEntry: false });
  if (!link) return {};
  if (!link.isSymbolicLink()) throw new Error(`${current} 已存在，保留原目录`);
  const name = readlinkSync(current);
  if (!/^snapshot-[a-zA-Z0-9]{6}$/.test(name)) throw new Error(`${current} 指向未知目录，未改动`);
  try {
    const info = JSON.parse(read(current, 'source.json'));
    if (isDeepStrictEqual(info.files, inspect(current))) return { name, info };
  } catch (error) {
    console.warn(`pstack 本地缓存需修复，${error.message}`);
  }
  return {};
}

function checkout(tmp) {
  const paths = [metadata, ...files.map((path) => path === subagents ? mode : path)];
  const tree = git(tmp, 'ls-tree', '-r', 'HEAD:pstack').split('\n');
  const regular = new Set(tree.filter((line) => line.startsWith('100644 blob ')).map((line) => line.split('\t')[1]));
  for (const path of paths) {
    if (!regular.has(path)) throw new Error(`上游缺少普通文件 ${path}`);
  }
  git(tmp, '-c', 'core.autocrlf=false', 'checkout', '-q', 'HEAD', '--', ...paths.map((path) => `pstack/${path}`));
  const dir = join(tmp, 'pstack');
  const { name, version } = JSON.parse(read(dir, metadata));
  if (name !== 'pstack' || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error('pstack 上游版本无效');
  writeFileSync(join(dir, subagents), runnerNotes(read(dir, mode)));
  rmSync(join(dir, mode));
  rmSync(join(dir, metadata));
  rmdirSync(join(dir, '.cursor-plugin'));
  return { version, files: inspect(dir) };
}

// Stage beside the current snapshot so publishing the validated set is one atomic rename.
function publish(tmp, root, previous) {
  const dest = mkdtempSync(join(root, 'snapshot-'));
  const link = join(tmp, 'current');
  renameSync(join(tmp, 'pstack'), dest);
  symlinkSync(basename(dest), link);
  renameSync(link, join(root, 'current'));
  if (previous) {
    try {
      rmSync(join(root, previous), { recursive: true, force: true });
    } catch (error) {
      console.warn(`pstack 已切换，未清理旧缓存 ${previous}。\n${error.message}`);
    }
  }
}

function changes(before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((path) => before[path] !== after[path])
    .map((path) => `${!before[path] ? '+' : !after[path] ? '-' : '~'}${path.replace(/^skills\//, '').replace(/\/SKILL.md$/, '')}`)
    .join(' ');
}

function refresh(tmp, root, previous) {
  git(tmp, 'clone', '-q', '--branch', 'main', '--depth=1', '--filter=blob:none', '--no-checkout', origin, '.');
  const [commit, tree] = git(tmp, 'rev-parse', 'HEAD', 'HEAD:pstack').split('\n');
  if (tree === previous.info?.tree) return `pstack ${previous.info.version} 已是最新`;
  const info = { commit, tree, ...checkout(tmp) };
  writeFileSync(join(tmp, 'pstack/source.json'), JSON.stringify(info, null, 2) + '\n');
  publish(tmp, root, previous.name);
  return `pstack ${info.version} (${commit.slice(0, 7)}) ${changes(previous.info?.files ?? {}, info.files)}`.trim();
}

export function syncPstack(home, command) {
  const root = join(home, '.cache/wayne-skills/pstack');
  const previous = cached(join(root, 'current'));
  mkdirSync(root, { recursive: true });
  const tmp = mkdtempSync(join(root, '.fetch-'));
  try {
    return refresh(tmp, root, previous);
  } catch (error) {
    if (command !== 'sync' || !previous.info) throw error;
    return `pstack 更新失败，保留 ${previous.info.version}。\n${error.message}`;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
