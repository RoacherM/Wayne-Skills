import { routes } from './routes.js';

/** @typedef {import('gpui-kit').Point} Point */
/** @typedef {Point & {w: number, h: number}} Box */

/** @param {Record<string, {task?: string, machine?: string}>} members
 * @param {string} board @param {import('./routes.js').WatchState} state
 */
export function topology(members, board, state) {
  const names = new Set(['coordinator', ...Object.keys(members)]);
  const nodes = [...names].map(name => {
    if (name === 'coordinator') return { name, role: 'Coordinator' };
    const { task, machine } = members[name];
    const role = [task, machine].find(label => label && /^[ -~]+$/.test(label));
    return { name, role: role ?? 'Worker' };
  });
  /** @type {Map<string, {id: string, from: string, to: string, count: number, seq: number}>} */
  const edges = new Map();
  /** @type {number} */
  let last;
  // An address typo isn't another agent. Each real recipient gets one edge per direction.
  for (const { seq, agent: from, targets } of routes(board, state).reverse()) {
    if (!names.has(from)) continue;
    for (const [to] of targets) {
      if (!names.has(to)) continue;
      const id = JSON.stringify([from, to]);
      const previous = edges.get(id);
      const count = previous ? previous.count + 1 : 1;
      edges.set(id, { id, from, to, count, seq });
      last = seq;
    }
  }
  const links = [...edges.values()].map(({ seq, ...edge }) => ({
    ...edge, latest: seq === last, paired: edges.has(JSON.stringify([edge.to, edge.from])),
  }));
  return { nodes, links };
}

/** @param {Box} node @param {Point} control */
function border(node, control) {
  const dx = control.x - node.x, dy = control.y - node.y;
  const scale = 0.5 / Math.max(Math.abs(dx) / node.w, Math.abs(dy) / node.h);
  return { x: node.x + dx * scale, y: node.y + dy * scale };
}

/** Opposite directions bend to opposite sides. Sample each curve for positioning the counts.
 * @param {ReturnType<typeof topology>['links'][number]} link
 * @param {Box} a @param {Box} b
 */
function curve(link, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const bend = link.paired ? Math.min(0.18, 42 / Math.hypot(dx, dy)) : 0;
  const control = { x: (a.x + b.x) / 2 - dy * bend, y: (a.y + b.y) / 2 + dx * bend };
  const start = border(a, control), end = border(b, control);
  const samples = Array.from({ length: 21 }, (_, i) => {
    const t = i / 20, s = 1 - t;
    return {
      x: s * s * start.x + 2 * t * s * control.x + t * t * end.x,
      y: s * s * start.y + 2 * t * s * control.y + t * t * end.y,
    };
  });
  return { ...link, start, control, end, samples };
}

/** The coordinator sits on the left, the first worker opposite. Traffic never rearranges the nodes.
 * @param {ReturnType<typeof topology>} graph @param {number} viewportWidth @param {number} viewportHeight
 */
export function layout(graph, viewportWidth = 0, viewportHeight = 0) {
  const count = graph.nodes.length;
  const w = 146, h = 66, margin = 36;
  const width = Math.max(viewportWidth, w + 2 * margin + (count === 1 ? 0 : Math.max(242, 88 * count)));
  const height = Math.max(viewportHeight, h + 2 * margin + (count < 3 ? 0 : 54 * count));
  const slots = [...graph.nodes.keys()];
  const opposite = Math.floor(count / 2);
  if (opposite > 1) slots.splice(1, 0, ...slots.splice(opposite, 1));
  const span = count % 2 ? 1 + Math.cos(Math.PI / count) : 2;
  const nodes = graph.nodes.map((node, i) => {
    const angle = slots[i] * 2 * Math.PI / count;
    const column = count === 1 ? 0.5 : (1 - Math.cos(angle)) / span;
    const x = Math.round(w / 2 + margin + column * (width - w - 2 * margin));
    const y = Math.round(height / 2 - Math.sin(angle) * (height - h - 2 * margin) / 2);
    return { ...node, x, y, w, h };
  });
  const positions = new Map(nodes.map(node => [node.name, node]));
  const paths = graph.links.map(l => curve(l, positions.get(l.from), positions.get(l.to)));
  /** @type {Point[]} */
  const labels = [];
  const links = paths.map(({ samples, ...link }) => {
    // Work out from the midpoint. Prefer covering a crossing to hiding another count.
    const free = [10, 13, 7, 16, 4].map(i => samples[i])
      .filter(p => labels.every(q => Math.hypot(q.x - p.x, q.y - p.y) >= 36));
    const badge = free.find(p => paths.every(path => path.samples === samples ||
      path.samples.every(q => Math.hypot(q.x - p.x, q.y - p.y) >= 22))) ?? free[0] ?? samples[10];
    labels.push(badge);
    return { ...link, badge };
  });
  return { width, height, nodes, links };
}
