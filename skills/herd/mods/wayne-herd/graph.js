import { div, PathBuilder } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';

/** @typedef {import('gpui-kit').Color} Color */
/** @typedef {Record<string, Color>} Palette */
/** @typedef {import('gpui-kit').Point} Point */
/** @typedef {ReturnType<typeof import('./topology.js').layout>} Layout */

/** @param {string} name */
function who(name) {
  return name === 'coordinator' ? 'Main Session' : name;
}

/** @param {PathBuilder} path @param {Color} color */
function paint(path, color) {
  return window.paint_path(path.build(), color).absolute().top(0).left(0).size_full();
}

/** @param {Point} tip @param {Point} control @param {Color} color */
function arrow(tip, control, color) {
  const angle = Math.atan2(tip.y - control.y, tip.x - control.x);
  const x = Math.cos(angle), y = Math.sin(angle);
  return paint(PathBuilder.fill().add_polygon([
    [tip.x, tip.y], [tip.x - 10 * x - 5 * y, tip.y - 10 * y + 5 * x],
    [tip.x - 10 * x + 5 * y, tip.y - 10 * y - 5 * x],
  ], true), color);
}

/** @param {Layout['links'][number]} link @param {Palette} t */
function label({ id, from, to, count, badge, latest }, t) {
  const width = Math.max(26, String(count).length * 8 + 14);
  const description = `${who(from)} → ${who(to)} · ${count} ${count === 1 ? 'message' : 'messages'}`;
  return h_flex().id(id).absolute().left(badge.x - width / 2).top(badge.y - 13).w(width).h(26)
    .rounded(13).justify_center().items_center().border_1().border_color(latest ? t.ansi6 : t.input)
    .bg(latest ? t.ansi6 : t.popover).text_color(latest ? t.surface : t.foreground).text_size(12).font_semibold()
    .tooltip(description).accessibility_label(description).child(String(count));
}

/** @param {Layout['nodes'][number]} node @param {Set<string>} active @param {Palette} t */
function agent({ name, role, x, y, w, h }, active, t) {
  return v_flex().id(`agent:${name}`).absolute().left(x - w / 2).top(y - h / 2).w(w).h(h).rounded(11)
    .gap(4).justify_center().items_center().bg(t.popover).border_1().border_color(active.has(name) ? t.ansi6 : t.input)
    .tooltip(`${who(name)} · ${role}`)
    .child(div().max_w(w - 20).truncate().font_semibold().text_size(15).text_color(t.foreground).child(who(name)))
    .child(div().max_w(w - 20).truncate().text_size(12).text_color(t.muted).child(role));
}

/** @param {Layout} layout @param {Palette} t */
export function graphView({ width, height, nodes, links }, t) {
  const canvas = div().relative().w(width).h(height).flex_none();
  const grid = PathBuilder.stroke(1).dash_array([1, 19]);
  for (let y = 10; y < height; y += 20) grid.move_to(10, y).line_to(width, y);
  canvas.child(paint(grid, t.border));
  const active = new Set();
  for (const { from, to, start, control, end, latest } of links) {
    if (latest) active.add(from).add(to);
    const color = latest ? t.ansi6 : t.muted;
    const path = PathBuilder.stroke(latest ? 2 : 1.3).move_to(start.x, start.y).curve_to(end.x, end.y, control.x, control.y);
    canvas.child(paint(path, color)).child(arrow(end, control, color));
  }
  return canvas.children(links.map(link => label(link, t))).children(nodes.map(node => agent(node, active, t)));
}
