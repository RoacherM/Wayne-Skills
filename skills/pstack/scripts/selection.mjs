import { dirname, join } from 'node:path/posix';

const commands = [
  'reframe', 'sharpen', 'architect', 'in-your-own-words',
  'how', 'why', 'teach', 'no-prose',
  'bro', 'ketchup', 'technical-writing', 'unslop',
];

const support = [
  'arena', 'principle-encode-lessons-in-structure',
  'principle-laziness-protocol', 'principle-prove-it-works',
  'principle-redesign-from-first-principles', 'principle-separate-before-serializing-shared-state',
];

const skill = (name) => `skills/${name}/SKILL.md`;
const names = [...commands, ...support];
export const mode = skill('poteto-mode');
export const subagents = 'skills/poteto-mode/subagents.md';
export const files = ['LICENSE', ...names.map(skill), 'skills/poteto-mode/playbooks/eval.md', subagents];

// Keep the runner guidance referenced by arena and Eval, without importing the mode's other workflows.
export function runnerNotes(source) {
  const section = source.split(/(?=^## )/m).find((part) => part.startsWith('## Subagents\n'));
  if (!section?.slice('## Subagents'.length).trim()) throw new Error(`${mode} 缺少 Subagents`);
  return section;
}

// Fail closed on new relative links and named invocations. Never install an extra skill by following a link.
function checkReferences(file, text) {
  for (const [, target] of text.matchAll(/\]\(([^)\s#]+)[^)]*\)/g)) {
    if (/^https?:\/\//.test(target)) continue;
    if (!files.includes(join(dirname(file), target))) throw new Error(`${file} 引用了未收录的 ${target}`);
  }
  for (const [, name, principle] of text.matchAll(/(?:\*\*|`)([a-z][a-z0-9-]*)(?:\*\*|`) (principle )?skill\b/g)) {
    const dep = principle ? `principle-${name}` : name;
    if (dep === 'poteto-mode' && [skill('arena'), skill('no-prose')].includes(file)) continue;
    if (!names.includes(dep)) throw new Error(`${file} 依赖未收录的 ${dep}`);
  }
}

export function validate(file, text) {
  if (!text.trim()) throw new Error(`${file} 为空`);
  if (file.endsWith('/SKILL.md')) {
    const header = text.match(/^---\nname: ([\w-]+)\n[\s\S]*?\n---\n/);
    if (!header || skill(header[1]) !== file) throw new Error(`${file} 的 name 不匹配`);
    if (!text.slice(header[0].length).trim()) throw new Error(`${file} 缺正文`);
  }
  checkReferences(file, text);
}
