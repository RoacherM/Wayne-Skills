const TAGS = { start: '派工', ready: '交接', blocked: '求助', rework: '打回', done: '交付' };

function workerProject(argv, here) {
  const [env, cd, , main, project, member] = argv;
  if (argv.length < 6 || env !== '/usr/bin/env' || cd !== '-C') return null;
  if (!main.startsWith('HERD_MAIN=') || !here.has(main.slice('HERD_MAIN='.length))) return null;
  if (!project.startsWith('HERD_PROJECT=/') || !member.startsWith('HERD_MEMBER=')) return null;
  return project.slice('HERD_PROJECT='.length);
}

// Only a worker launched by herd-layout in this tab can select a board automatically.
export function projectForTab(tab, panes, terminals) {
  const here = new Set(panes.filter(p => p.tab === tab).map(p => p.terminal));
  const projects = new Set();
  for (const { address, argv } of terminals) {
    if (!here.has(address) || !argv) continue;
    const folder = workerProject(argv, here);
    if (folder) projects.add(folder);
  }
  return projects.size === 1 ? [...projects][0] : null;
}

// A receipt belongs to one recipient, not the whole post. Older boards recorded 1 for both kinds of success.
function receipts(state) {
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

function post(line, index) {
  const { seq, agent, time, text } = JSON.parse(line);
  if (!Number.isInteger(seq) || typeof text !== 'string' || typeof agent !== 'string') {
    throw new Error(`board.jsonl 第 ${index + 1} 条格式有误`);
  }
  const header = /^\s*((?:@[\w-]+\s+)+)\[(start|ready|blocked|rework|done)\]\s*/i.exec(text);
  if (!header) return { seq, agent, time, text, kind: '消息', body: text, names: [] };
  const kind = TAGS[header[2].toLowerCase()];
  const names = header[1].trim().toLowerCase().split(/\s+/).map(token => token.slice(1));
  return { seq, agent, time, text, kind, body: text.slice(header[0].length), names };
}

export function routes(board, state) {
  const delivered = receipts(state);
  const messages = [];
  for (const line of board.split('\n')) {
    if (!line.trim()) continue;
    const { names, ...message } = post(line, messages.length);
    // Keep the order from the post even as recipients move between receipt groups.
    const targets = new Map();
    for (const name of names) {
      if (name !== message.agent) targets.set(name, message.seq <= state.last_seq ? 'untracked' : 'posted');
    }
    for (const [name, status] of delivered.get(String(message.seq)) ?? []) targets.set(name, status);
    messages.push({ ...message, targets: [...targets] });
  }
  return messages.reverse();
}
