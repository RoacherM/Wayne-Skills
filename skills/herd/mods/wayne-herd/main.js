import { View, div } from 'gpui-kit';
import { h_flex, ScrollHandle, v_flex } from 'gpui-base';
import { checking, closeOverlay, focused, panes, pickFolder, props, readTextFile, terminals, theme, watchFolder } from 'herdr';
import { projectForTab, routes } from './routes.js';

const STATUS = {
  ok: ['已发出', 'done'], notify: ['已写通知', 'done'], recorded: ['已记录', 'done'],
  posted: ['待派送', 'muted'], starting: ['启动中', 'ansi3'], working: ['等空闲', 'ansi3'],
  blocked: ['等解锁', 'ansi3'], denied: ['已拦截', 'blocked'], missing: ['未找到', 'blocked'],
  finished: ['已退出', 'blocked'], exited: ['已退出', 'blocked'], untracked: ['无回执', 'muted'],
  unknown: ['结果未知', 'blocked'],
};

function who(name) {
  return name === 'coordinator' ? '主会话' : name;
}

function action(id, label, handler) {
  const t = theme();
  return div().id(id).rounded(5).px(8).py(4).text_color(t.muted).cursor_pointer()
    .hover(s => s.bg(t.hover).text_color(t.foreground)).on_click(handler).child(label);
}

function link() {
  return h_flex().items_center().gap(5).px(8).flex_none()
    .children(Array.from({ length: 6 }, () => div().w(5).h(2).bg(theme().ansi6)));
}

async function history(folder) {
  const raw = await readTextFile(`${folder}/roster.json`);
  if (!raw) throw new Error('请选择包含 roster.json 的 Herd 项目目录。');
  const { members } = JSON.parse(raw);
  if (!members || typeof members !== 'object' || Array.isArray(members)) {
    throw new Error('roster.json 缺少 members。');
  }
  try {
    const [board, state] = await Promise.all(['board.jsonl', 'watch.state.json'].map(f => readTextFile(`${folder}/${f}`)));
    return { members, messages: routes(board ?? '', JSON.parse(state ?? '{}')), error: '' };
  } catch (e) {
    // An append can trigger the watch before the last line is complete. Keep watching for the next write.
    return { messages: null, error: `读取记录失败：${e.message}` };
  }
}

export default class Herd extends View {
  init(_props, cx) {
    this.error = '';
    this.history = ScrollHandle.new();
    if (checking()) return;
    const folder = projectForTab(focused()?.tab, panes(), terminals());
    if (folder) this.open(folder, cx);
  }

  close() {
    this.project?.watch?.cancel();
    this.project = null;
  }

  open(folder, cx) {
    this.close();
    const project = this.project = { folder };
    this.selected = null;
    this.history.scroll_to_item(0);
    this.messages = null;
    this.error = '';
    cx.spawn(async cx => {
      try {
        do {
          project.watch = watchFolder(folder);
          const snapshot = await history(folder);
          if (this.project !== project) return;
          project.members = snapshot.members;
          this.messages = snapshot.messages;
          this.error = snapshot.error;
          cx.notify();
        } while ((await project.watch).length && this.project === project);
      } catch (e) {
        if (this.project !== project) return;
        project.watch?.cancel();
        this.error = e.message;
        cx.notify();
      }
    });
  }

  choose(cx) {
    cx.spawn(async cx => {
      try {
        const folder = await pickFolder({ prompt: '查看 Herd 通信' });
        if (folder) this.open(folder, cx);
      } catch (e) {
        this.error = e.message;
      }
      cx.notify();
    });
  }

  render() {
    const t = theme();
    const root = v_flex().id('herd').size_full().min_h(0).p(20).gap(14).bg(t.popover).text_size(13).text_color(t.foreground)
      .child(h_flex().items_center().gap(12)
        .child(div().text_size(17).font_semibold().child('Herd 通信'))
        .child(div().flex_1().truncate().text_color(t.muted).child(this.project?.folder.split('/').pop() ?? ''))
        .child(action('choose', '打开项目…', (_, cx) => this.choose(cx)))
        .child(action('close', '×', () => closeOverlay(props().overlay)).text_size(17)));
    if (this.error) return root.child(div().text_color(t.blocked).child(this.error));
    if (!this.messages?.length) {
      const status = this.messages ? '还没有消息。发帖后会在这里显示。' : '正在读取通信记录…';
      return root.child(v_flex().flex_1().items_center().justify_center().gap(8).text_color(t.muted)
        .child(this.project ? status : '当前页没有 Herd 项目。点击「打开项目」查看以前的通信。'));
    }
    const current = this.messages.find(m => m.seq === this.selected) ?? this.messages[0];
    return root.child(this.route(current))
      .child(div().id(`text-${current.seq}`).h(50).overflow_y_scrollbar().px(2).child(current.text))
      .child(h_flex().border_t_1().border_color(t.border).pt(12).items_center().gap(10)
        .child(div().font_semibold().child(`通信记录  ${this.messages.length}`))
        .child(div().flex_1().text_color(t.muted).child('发出不代表已读'))
        .when(this.selected != null, el => el.child(action('latest', '回到最新', (_, cx) => {
          this.selected = null;
          this.history.scroll_to_item(0);
          cx.notify();
        }))))
      .child(v_flex().id('history').flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.history).gap(2)
        .children(this.messages.map(m => this.row(m, current))));
  }

  role(name) {
    if (name === 'coordinator') return '协调与验收';
    const member = this.project.members[name];
    return member?.task ?? member?.machine ?? 'Worker';
  }

  route(message) {
    const t = theme();
    const node = (title, detail, border) => v_flex().w(146).h(78).rounded(10).gap(6).border_1().border_color(border)
      .bg(t.surface).items_center().justify_center()
      .child(div().max_w(130).truncate().text_size(15).font_semibold().child(title))
      .child(div().max_w(130).truncate().text_color(t.muted).child(detail));
    const flow = h_flex().items_center().py(10)
      .child(node(who(message.agent), this.role(message.agent), t.input))
      .child(link())
      .child(node('Herd', `#${message.seq} · ${message.kind}`, t.ansi6));
    if (!message.targets.length) return flow.child(link()).child(div().text_color(t.muted).child('仅公告板 · 无派送记录'));
    const height = Math.min(3, message.targets.length) * 50 - 6;
    return flow.child(v_flex().id(`to-${message.seq}`).flex_1().h(height).overflow_y_scrollbar().gap(6)
      .children(message.targets.map(([name, status]) => {
        const [label, tone] = STATUS[status] ?? STATUS.unknown;
        return h_flex().items_center().flex_none().child(link())
          .child(h_flex().h(44).flex_1().min_w(0).items_center().px(14).gap(12).rounded(9).border_1().border_color(t.input)
            .child(div().max_w(140).truncate().font_semibold().child(who(name)))
            .child(div().flex_1().truncate().text_color(t.muted).child(this.role(name)))
            .child(div().w(7).h(7).rounded(4).bg(t[tone]))
            .child(div().text_color(t[tone]).child(label)));
      })));
  }

  row(message, current) {
    const t = theme();
    const { seq, agent, time, kind, body, targets } = message;
    const target = targets.map(([name]) => who(name)).join('、') || '公告板';
    return h_flex().id(`post-${seq}`).flex_none().h(36).items_center().gap(12).px(10).rounded(6).cursor_pointer()
      .when(current.seq === seq, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover)).on_click((_, cx) => { this.selected = seq; cx.notify(); })
      .child(div().w(36).text_color(t.muted).child(`#${seq}`))
      .child(div().w(66).text_color(t.muted).child(new Date(time).toTimeString().slice(0, 8)))
      .child(div().w(190).truncate().child(`${who(agent)}  →  ${target}`))
      .child(div().text_color(kind === '打回' || kind === '求助' ? t.ansi3 : t.ansi6).child(kind))
      .child(div().flex_1().truncate().text_color(t.muted).child(body.replace(/\s+/g, ' ')));
  }
}
