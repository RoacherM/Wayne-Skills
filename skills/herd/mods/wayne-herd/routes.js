/** @typedef {Record<string, unknown> & {last_seq?: number}} WatchState */
/** @type {Record<string, string>} */
const TAGS = { start: '派工', ready: '交接', blocked: '求助', rework: '打回', done: '交付' };

/** @param {string} address @param {string[]} argv @param {Set<string>} here */
function workerProject(address, argv, here) {
  const [env, cd, , main, project, member] = argv;
  if (argv.length < 6 || env !== '/usr/bin/env' || cd !== '-C') return null;
  const owner = /^HERD_MAIN=(.+)$/.exec(main)?.[1];
  if (owner === address || !here.has(owner)) return null;
  if (!project.startsWith('HERD_PROJECT=/') || !/^HERD_MEMBER=.+/.test(member)) return null;
  return project.slice('HERD_PROJECT='.length);
}

/** Only a worker launched by herd-layout alongside its main session identifies a board.
 * @param {string} tab @param {import('herdr').PaneInfo[]} panes
 * @param {ReturnType<typeof import('herdr').terminals>} terminals
 */
export function projectForTab(tab, panes, terminals) {
  const here = new Set(panes.filter(p => p.tab === tab).map(p => p.terminal));
  const projects = new Set();
  for (const { address, argv } of terminals) {
    if (!here.has(address) || !argv) continue;
    const folder = workerProject(address, argv, here);
    if (folder) projects.add(folder);
  }
  return projects.size === 1 ? [...projects][0] : null;
}

/** Older boards recorded 1 for both kinds of success. @param {WatchState} state */
function receipts(state) {
  /** @type {Map<string, Map<string, string>>} */
  const byPost = new Map();
  for (const field of ['blocked_logged', 'failed', 'notified']) {
    for (const [key, value] of Object.entries(state[field] ?? {})) {
      const [seq, name] = key.split(':');
      if (!byPost.has(seq)) byPost.set(seq, new Map());
      const legacy = field === 'blocked_logged' ? 'blocked' : 'recorded';
      byPost.get(seq).set(name, value === 1 ? legacy : value);
    }
  }
  return byPost;
}

/** @param {string} line @param {number} index */
function post(line, index) {
  const { seq, agent, time, text } = JSON.parse(line);
  if (!Number.isSafeInteger(seq) || seq < 1 || typeof text !== 'string' || typeof agent !== 'string') {
    throw new Error(`board.jsonl 第 ${index + 1} 条格式有误`);
  }
  const header = /^\s*((?:@[\w-]+\s+)+)\[(start|ready|blocked|rework|done)\]\s*/i.exec(text);
  if (!header) return { seq, agent, time, text, kind: '消息', body: text, names: [] };
  const kind = TAGS[header[2].toLowerCase()];
  const names = header[1].trim().toLowerCase().split(/\s+/).map(token => token.slice(1));
  return { seq, agent, time, text, kind, body: text.slice(header[0].length), names };
}

/** @param {string} board @param {WatchState} state */
export function routes(board, state) {
  const delivered = receipts(state);
  /** @type {Map<number, Omit<ReturnType<typeof post>, 'names'> & {targets: [string, string][]}>} */
  const messages = new Map();
  for (const [index, line] of board.split('\n').entries()) {
    if (!line.trim()) continue;
    const { names, ...message } = post(line, index);
    const { seq } = message;
    const existing = messages.get(seq);
    if (existing && (existing.agent !== message.agent || existing.text !== message.text)) {
      throw new Error(`board.jsonl 消息 #${seq} 冲突`);
    }
    // Only free-form legacy posts need receipts to identify their recipients.
    const records = delivered.get(String(seq));
    const targets = new Set(names.length ? names : records?.keys());
    targets.delete(message.agent);
    const pending = seq <= state.last_seq ? 'untracked' : 'posted';
    messages.set(seq, { ...message, targets: [...targets].map(name => [name, records?.get(name) ?? pending]) });
  }
  return [...messages.values()].sort((a, b) => b.seq - a.seq);
}
