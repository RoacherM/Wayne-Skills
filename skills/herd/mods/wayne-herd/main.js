import { View, div } from 'gpui-kit';
import { h_flex, v_flex } from 'gpui-base';
import { checking, closeOverlay, focused, panes, props, readTextFile, settings, terminals, theme, watchFolder } from 'herdr';
import { graphView } from './graph.js';
import { projectForTab } from './routes.js';
import { layout, topology } from './topology.js';

/** @typedef {{folder: string | null, watch?: import('herdr').FolderWatch, graph?: ReturnType<typeof topology>, error?: string}} Source */

/** @param {Source} source */
async function refresh(source) {
  try {
    const [roster, board, state] = await Promise.all(['roster.json', 'board.jsonl', 'watch.state.json']
      .map(file => readTextFile(`${source.folder}/${file}`)));
    const members = JSON.parse(roster)?.members;
    if (!members || typeof members !== 'object' || Array.isArray(members)) throw new Error('Invalid members in roster.json');
    source.graph = topology(members, board ?? '', JSON.parse(state ?? '{}'));
    source.error = null;
  } catch {
    // The watcher can fire halfway through an append. Keep the last complete graph until the next write.
    source.error = source.graph ? 'Update failed. Showing the last graph.' : 'Could not load the graph.';
  }
}

export default class Herd extends View {
  close() {
    this.source?.watch?.cancel();
    this.source = null;
  }

  /** @param {string | null} folder @param {import('gpui-kit').Context} cx */
  follow(folder, cx) {
    if (this.source?.folder === folder) return;
    this.close();
    /** @type {Source} */
    const source = { folder };
    this.source = source;
    if (!folder) return;
    cx.spawn(async cx => {
      try {
        do {
          source.watch = watchFolder(folder);
          await refresh(source);
          if (this.source !== source) return;
          cx.notify();
        } while ((await source.watch).length && this.source === source);
      } catch {
        if (this.source !== source) return;
        source.error = 'Live updates stopped.';
        cx.notify();
      }
    });
  }

  /** @param {import('gpui-kit').Context} cx */
  render(cx) {
    // A worker's argv may arrive after the pane, and the user can switch tabs with the overlay open.
    const folder = checking() ? null : projectForTab(focused()?.tab, panes(), terminals());
    this.follow(folder, cx);
    const t = /** @type {import('./graph.js').Palette} */ (theme());
    const root = v_flex().id('herd').relative().size_full().bg(t.surface).text_color(t.muted).text_size(13)
      .on_size_change(({ width, height }, cx) => {
        const zoom = Number(settings().zoom ?? 1);
        this.width = Math.floor(width / zoom);
        this.height = Math.floor(height / zoom);
        cx.notify();
      });
    const { graph, error } = this.source;
    if (graph) {
      root.child(div().id('viewport').size_full().overflow_scrollbar()
        .child(graphView(layout(graph, this.width, this.height), t)));
      if (error) root.child(div().absolute().top(12).left(16).right(48).truncate().text_color(t.blocked).child(error));
    } else {
      const message = error ?? (folder ? 'Loading graph…' : 'No Herd team in this tab.');
      root.child(v_flex().flex_1().items_center().justify_center().child(message));
    }
    return root.child(h_flex().id('close').absolute().right(10).top(10).size(26).rounded(6).justify_center().items_center()
      .cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground)).accessibility_label('Close graph')
      .on_click(() => closeOverlay(props().overlay)).text_size(17).child('×'));
  }
}
