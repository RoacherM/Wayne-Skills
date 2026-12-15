---
name: nsh
description: '开发、调试、测试和打包 Native Shell (NSH) 应用。适用于 nsh.json、从 nsh 或 nsh/base 导入的 TSX、nsh-* Rust crate、nshm 混合项目。涵盖窗口白屏、信号不刷新、列表复用和跨版本迁移。普通 shell 脚本、React Native 和网页项目无需使用。'
---

# Native Shell 开发

先弄清应用跑在哪个平台、从哪里启动、用户做了什么。修问题先复现这一条路径，再用同样的操作验证。改界面时同时用 `nsh-design-guides`。

## 先看项目用的版本

在应用目录执行 `nsh --version`，读项目约定、`nsh.json`、入口、现有测试和相关锁文件。`nsh.json.version` 是应用版本。CLI 和项目约定不一致时，找仓库固定的工具链，避免直接重建类型或迁移项目。

对照当前 CLI 的 `nsh <命令> --help` 和同版本生成的 `.nsh/types/nsh/*.d.ts`。缺类型时用匹配的 `nsh check` 生成。不要手改 `.nsh/`。有疑问，在临时目录用同一个 CLI 跑 `nsh init demo --template ts`，混合或纯 Rust 分别换成 `mixed`、`rust`。

| 问题 | 0.6.1 | 0.9.0 |
| --- | --- | --- |
| 单窗口 TSX | `mount(App)` 已有主窗口。再写 `<Window id="main">` 会重名，可能白屏 | `mount(App)` 仍可用。多窗口可从 `nsh/desktop` 引入 `Window` 并用 `mount(() => <Window id="main">{App}</Window>)` |
| 混合模板 | `"rust": "."` 指向根 crate，检查 `src/lib.rs` 和 `应用名/native` 导入 | `dependencies` 的 `path` 指向 `ext/<名称>`，核对 `nsh.lock` 和对应 crate |
| `nsh update` | 升级 CLI 本身 | 更新项目的 nshm 依赖，升级 CLI 用 `nsh upgrade` |

两版模板与窗口行为在 2026-12-15 实测。其他版本先核对[迁移说明](https://nsh.dev/releases/upgrade)。保留现有结构，不要为修一个页面顺手升级工具链。上游参考可能跟随 main，遇到冲突以项目版本的类型、示例和运行结果为准。

## TSX 怎么写

- 组件函数在挂载时执行一次。`signal` 存可变值，`computed` 推导值，读操作放在 JSX、推导函数或事件发生处。`const { value } = props` 和 `const value = props.value` 都会留下初始值。改用 `<Text>{props.value}</Text>`。要拆分并转发 props 时查 `split`。
- `.set(next)` 替换值，`.update(prev => next)` 依赖前值。对象或数组返回新引用。原地修改再返回原对象可能让界面一直停在旧值。用 `effect` 同步外部系统，返回解除订阅的函数，用 `cleanup` 回收组件持有的资源。
- `View`、`Text`、`List` 从 `nsh` 导入，`Button`、`Input` 从 `nsh/base` 导入。文字包进 `Text`。把网页写法 `className`、`onClick`、`e.target.value` 分别换成 `class`、`onPress`、`onChange={({ value }) => draft.set(value)}`。不要依赖 DOM、React hooks 或 Node 内置模块。
- `<If when={ok()} else={…}>` 和 `<Each of={rows()} key={row => row.id}>` 是全局 JSX 标签，无需导入。长列表用 `List`，给滚动区明确的高度约束。`keyExtractor` 接收数据，渲染回调接收读取函数。在 JSX 和事件中取 `row()`。
- **即使键稳定，单元格也会复用。** 把 `selectedId` 放在列表外，行内比较 `selectedId() === row().id`。测试时选中一条、滚远、确认其他行没有继承选中态，再滚回核对原条目。
- 异步读取用 `resource(id, async (key, { signal }) => …)`。传入信号本身或 `() => id()`，把取消信号交给 `fetch(url, { signal })`，检查 `response.ok`。来源返回 `false`、`null` 或 `undefined` 时暂停取数。
- 只有最近一次请求能提交结果。刷新期间或失败后仍可能读到上次成功值。结合 `.loading()`、`.error()` 和当前数据区分首次加载与刷新。切换账户时核对结果所属 ID，失败可用 `.refetch()` 重试。

## Rust 和混合项目

- 沿用项目选型。新项目没有语言约束时，先用 TSX 验证交互。需要调用本地库或处理大量计算，再把相应操作放进 Rust 模块。
- 混合项目沿着 **TSX 导入名 → `#[native_module("…")]` → 注册项 → `.nsh/types/` 生成声明** 排查。组件、函数模块、类分别核对 `.register`、`.module`、`.class`。Rust 签名改变后重跑 `nsh check` 并测一次跨语言调用。
- 纯 Rust 看 `nsh.json` 的 `rust` 和 `root`、`#[component]` 及根组件注册。动态内容放在闭包里读取，如 `text(move || count.get().to_string())`。从 TS 测根组件用 `open(".")`。迁到 0.9 时核对 Rust 的 `virtual_list → list`、`Stack → NavStack`、`Screen → NavPage`，别对 TSX 全库替换。

## 怎么知道改对了

| 在应用根目录执行 | 能发现的问题 |
| --- | --- |
| `nsh check` | 属性拼错、从 `nsh` 导入 `If`、声明与 Rust 导出不一致。仅构建可能漏掉这些错误 |
| `nsh build` | 入口、打包和 JSX 编译错误。直接在 `View` 下写裸文本能过类型检查，在构建时被拒绝 |
| `nsh test` | 断言操作后的可见结果。提前解构 props 的计数器即使前两步都过，按两次仍显示 0 |
| `nsh test --trace` | 跟踪事件和界面更新。白屏先找窗口重名警告，再查入口、布局和状态 |

- 无头 `open` 默认模拟 iOS。桌面测试显式选 `platform: "macos"` 等目标。先用 `nsh test --filter "用例名"` 缩小范围。Rust 单测在对应 crate 跑 `cargo test`，跨语言交互再用 `nsh test`。
- 异步结果用 `app.waitFor` 或 `app.waitUntil` 等待，用 `network` 和 `clock: {}` 模拟乱序响应、失败和重试。遇到 `ERR_ACCESS_DENIED` 时先看 `permission`、`resource`，再对照 `nsh.json` 的 `capabilities` 和[宿主授权](https://nsh.dev/docs/sandbox-and-capabilities/)，只申请操作所需的权限。
- 用 `nsh run` 在目标宿主验证输入法、焦点、渲染和手势。终端界面用 `nsh run --target tui`。运行会抢占键鼠的命令前先确认，交付时区分无头测试和实际设备验收。

## 可直接跑的 TSX 例子

在 `ts` 模板中替换下面两个文件，依次运行 `nsh check`、`nsh build` 和 `nsh test`。单窗口桌面项目按布局给 `nsh.json` 的 `window` 设置 `minSize` 和 `maxSize`，见 `nsh-design-guides`。

`App.tsx`

```tsx
import { computed, List, mount, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";

type Task = { id: number; title: string };

function App() {
  const draft = signal("");
  const tasks = signal<Task[]>([]);
  const title = computed(() => draft().trim());
  let nextId = 1;

  function add() {
    const text = title();
    if (!text) return;
    const task = { id: nextId++, title: text };
    tasks.update(rows => [...rows, task]);
    draft.set("");
  }

  return (
    <View class="flex-1 gap-3 p-4 bg-background">
      <Text class="text-foreground">New task</Text>
      <View class="flex-row items-center gap-2">
        <Input testID="draft" class="flex-1 border border-input p-2 text-foreground"
          accessibilityLabel="New task" value={draft()}
          onChange={({ value }) => draft.set(value)} onSubmit={add} />
        <Button testID="add" disabled={!title()} onPress={add}
          class="bg-primary px-4 py-2 active:opacity-60 disabled:opacity-40">
          <Text class="text-primary-foreground">Add</Text>
        </Button>
      </View>
      <List each={tasks()} keyExtractor={task => String(task.id)}
        estimatedItemSize={48} class="flex-1" empty={<Text class="text-muted-foreground">No tasks</Text>}>
        {task => <Text class="p-3 text-foreground">{task().title}</Text>}
      </List>
    </View>
  );
}

mount(App);
```

`App.test.tsx`

```tsx
import { expect, open, test } from "nsh/test";

test("add by button or return", async () => {
  const app = await open("./App.tsx", { platform: "macos", width: 720, height: 480 });
  expect(app.shows("No tasks")).toBe(true);
  expect(app.enabled("role:button[Add]")).toBe(false);
  await app.type("id:draft", "   ");
  await app.submit("id:draft");
  expect(app.shows("No tasks")).toBe(true);
  await app.clear("id:draft");
  await app.type("id:draft", "  Read  ");
  await app.press("role:button[Add]");
  expect(app.value("id:draft")).toBe("");
  expect(app.shows("No tasks")).toBe(false);
  expect(app.texts()).toContain("Read");
  await app.type("id:draft", "Write");
  await app.submit("id:draft");
  expect(app.texts()).toContain("Read");
  expect(app.texts()).toContain("Write");
  expect(app.enabled("role:button[Add]")).toBe(false);
});

test("narrow dark window", async () => {
  const app = await open("./App.tsx", {
    platform: "macos", width: 360, height: 280, colorScheme: "dark", reducedMotion: true,
  });
  await app.type("id:draft", "核对清单");
  await app.submit("id:draft");
  expect(app.texts()).toContain("核对清单");
});
```

## 按需查资料

以下相对路径从本技能目录算起。只读与当前任务相关的章节。

- TSX 细节看 [tsx.md](references/tsx.md) 和[完整应用](references/tsx-recipe.md)。核对官方[响应式](https://nsh.dev/docs/reactivity/)、[组件与窗口](https://nsh.dev/docs/jsx-and-components/)、[列表](https://nsh.dev/docs/lists/)及[测试](https://nsh.dev/docs/testing-and-trace/)。
- 混合项目看 [mixed.md](references/mixed.md) 和 [nshm](https://nsh.dev/docs/nshm/)。纯 Rust 看[语法](references/rust.md)、[控件](references/rust-ui.md)、[测试](references/rust-testing.md)、[完整应用](references/rust-recipe.md)。
- 启动、TUI、打包、签名和故障排查看 [tooling.md](references/tooling.md) 及对应版本的 [CLI](https://nsh.dev/docs/cli/)。代码组织看[编码规范](references/coding-guides.md)。
- [上游技能原文](upstream.md)与[官网目录](https://nsh.dev/llms.txt)供补查 API。按用户授权决定是否安装、发布或访问外部服务。
