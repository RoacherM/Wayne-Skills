---
name: herd
description: >
  在 Herdr 里组织多 Agent 协作：原对话留在左边，右边按任务竖排 Worker，底部共用可见 Terminal。
  用户要统筹派活、分屏并行、跨机或跨 CLI 协作、比较模型、跑无人值守任务、查看 Agent 通信拓扑或排查漏派时使用。
  只要右边跑脚本或操作单个分屏时用 herdr。不要因为任务能拆就自行启动其他 Agent。
---

# Herd

**左边始终是用户正在聊的主会话。右边只有一列，从上到下按分工排 Worker，最后一格固定给 Terminal。** 主会话负责拆任务、接收阻塞和集成验收。Worker 之间通过公告板直接交接，不等主会话转述。

如果已有 `$HERD_MEMBER`，你是 Worker。读 `$HERD_PROJECT/BRIEF.md` 和自己的派工帖，按任务书执行，不再组队。

## 只看当前页的通信拓扑

用户只想看谁在和谁通信时，按 `herdr` 确认在本机 Herdr.app 内。已安装 [Herd: Communication Graph](mods/wayne-herd/) 时先看 `herdr-app status` 的 `overlays`，没有 `wayne-herd` 才运行 `herdr-app do mod.open --name wayne-herd`，再核对状态。重复执行会关图。未安装时给出[安装说明](../../README.md#在-herdrapp-查看-herd-通信)，不擅自安装。

图自动跟随当前页 `herd-layout` 绑定的唯一公告板。没有匹配的团队就停在空态，不选目录、切页或新建团队。箭头指向收件人，数字按方向累计，最新一条定向消息的连线高亮。图不显示正文，连线不代表已读。

## 先确定哪里能并行

1. 定一个能复现的验收场景，写清用户要看到的结果和一个能推翻方案的反例。对每份交付列出负责人、独占写入路径、可立即做的事、依赖谁、给谁什么、怎样复验。一个共享接口只有一个人改。
2. 只给能独立推进的工作开窗。若三个人都要等同一个工具，先让一人做好最小可运行接口；其他人有独立的样例可准备才并行，否则排到下一轮。多人比较方案用不同工作区、相同输入和验收标准。
3. 独立评审按 `vibe-coding` 的统一评审规则，基于冻结的改动审一次。不要让实现者审核自己。跨仓纠偏只投 `~/.agents/corrections/inbox/`。

## 在当前页打开工作区

以下是本机 Herdr.app 路径（Python 3.11+、`hc`、`herdr-app`、`/bin/zsh`）。先按 `herdr` skill 确认环境。没有 `$HC_TERMINAL_ID` 时可以准备任务书、预览，不从外面操作别人的窗口。旧终端版、远端和专用无人值守会话见文末。

`H` 指向本 skill 的 `bin`，`P` 是本轮的公告板目录。示例假设装在 `~/.agents/skills`。新任务用新目录，恢复任务先读原板和 `herd-watch status`，不要重发历史任务。

```sh
H="$HOME/.agents/skills/herd/bin"
P="$HOME/herd/replay-demo"
"$H/herd-run" -- "$H/herd-preflight" local paco claude
```

`herd-preflight` 会实际调用模型。只测本轮要用且获准调用的 `cli[:model]`，用户要全测才传 `--all`。`ok` 可派，`no-capacity`（503）稍后再试，`quota` 换已确认可用的备用模型。CLI 不等于模型，核对实际路由；视觉工作不用 GPT 或 Argon。支持 `agy`、`claude`、`codex`、`pi`、`paco`（旧名 `epi`）、`droid`、`grok`。

在 `$P` 填一份共享的 [BRIEF.md 中文模板](templates/BRIEF.zh-CN.md) 或 [英文模板](templates/BRIEF.md)，再填 [roster.json](templates/roster.json)。有截止时间时写本地时间和 `deadline_utc`（ISO 8601，带 `Z`）。

- `members` 按从上到下的顺序填写。名字用小写英文、数字、连字符或下划线，首字符为字母或数字。`task` 用简短英文，供拓扑图显示。`cwd` 是已有工作区的绝对路径，`argv` 只写交互 CLI 和参数。**任务只发在板上一次**，不塞进启动参数。
- `coordinator.mode` 留 `notify`。不要预填 `pane`、`agent` 或 `terminal`，脚本会绑定实际 ID。检查预览里的程序、参数、目录和各自职责再应用。

```sh
"$H/herd-layout" "$P"
"$H/herd-layout" "$P" --apply
```

`--apply` 从原会话定位同一 Tab，复用自己的 Terminal，创建等高分屏，核对顺序，再写回绑定。重复运行只核对，不重启。遇到已有无关分屏、绑定冲突、启动中断或信任提示，先看 `herdr-app ls`、`hc get --json <ID>` 和对应屏幕，保留用户输入，请用户处理需要本人决定的提示。不要用新 Tab、隐藏进程或自动按回车绕过。

## 脚本在右下角实际执行

主会话和每位 Worker 都用 `herd-run -- 命令 参数…` 跑脚本、构建、测试、探针和验收。它在调用者的当前目录执行，共用这一页的前台 zsh，逐条排队，保留命令、输出和退出码。只有分屏控制、公告板读写和查询状态直接调用；后台的 `herd-watch` 只负责通知和巡检，不执行项目任务。

```sh
"$H/herd-run" -- npm test
"$H/herd-run" -- bash -o pipefail -c 'npm test 2>&1 | tee test.log'
```

命令行和输出对人可见，不传密钥。多行任务先存成脚本；管道和重定向放在引号内。命令之间不保留目录或环境变更。返回给 Agent 的输出只取最近约 200 行；长输出用 `tee` 保留原始记录。终端忙、有输入草稿或不属于本页时不接管。超时或结果未知，先看该 Terminal 的 `hc read --lines 60 <ID>`，不能当失败重跑或转到后台。

## 只叫醒下一步要行动的人

先确认 Worker 已绑定，再启动本轮唯一的 watcher。下面三个席位都能立即交付一部分工作，所以分别派工。

```sh
HERD_LANG=zh "$H/herd-watch" start "$P"
"$H/herd-post" "$P" coordinator '@replay [start] 统一回放接口，交一个能跑的最小样例。'
"$H/herd-post" "$P" coordinator '@audio [start] 准备空音轨样例，接口就绪后接入。'
"$H/herd-post" "$P" coordinator '@video [start] 准备缺帧样例，接口就绪后接入。'
"$H/herd-read" "$P" --since 0
"$H/herd-watch" status "$P"
```

格式是 `@收件人 [类型] 正文`，多人时在类型前逐个写全名。只路由开头点名的人，正文可以引用其他成员。引用前帖用 `#序号`。板上保留可公开的协作信息，日志和原始材料给路径。旧式自由文本仍会扫描全文的 `@名字`、`@all` 和 `@fix` 分组，不用它派工。

- `[start]`：主会话给每人一项独立交付。收到 `[board] #N` 先读原帖和新进展，摘要可能截断。
- `[blocked]`：缺输入时直接问能解锁的人。例如 audio 发 `@replay [blocked] #2 空音轨样例已备好。回放器收文件路径还是请求体？`。没有明确负责人或需要改边界时找 `@coordinator`。能先做别的就继续，不反复催问。
- `[ready]`：提供方给出版本、可访问路径和能运行的例子。例如 replay 发 `@audio @video [ready] 回放器 v2 支持 body_file，见 samples/min.json，运行 ./replay samples/min.json`。独立 worktree 要给出提交或共享绝对路径。
- `[done]`：Worker 提交 `@coordinator [done] 改动、检查结果、报告路径`。`hc` 的 `idle` / `done` 只代表停手。主会话在集成工作区复验每项交付和整体场景，全部通过才算完成。
- `[rework]`：只打回失败项，例如 `@video [rework] #9 缺帧用例退出 1，见 logs/video.log`。重新交付后再验。到约定时间按现有产物收卷，列明未验证项。

主会话在等候和验收前主动读新帖、查看 `herd-watch status`。`@coordinator` 和超时、冷场、额度、派送失败等告警写入 `alerts.jsonl`，不向左屏输入。结束时贴一条不点名的结论，执行 `"$H/herd-watch" stop "$P"`，保留板和 Terminal 历史。只在需要收屏时关闭核实过的自建 Worker。

## 排查漏派

用 `herd-read` 找原帖，按序号和收件人分别核对 `watch.state.json` 和 `watch.log`。`notify` 只表示写入主会话的通知文件，旧回执 `1` 只表示有记录。不要抓取私聊、终端输出或模型内部过程来推断已读。

`herd-watch` 默认每 20 秒检查一次。正在启动、工作或阻塞时保留该收件人的待发项，其他人照常接收。被拦截、目标退出或结果未知时，检查绑定和原帖后再决定是否单独补发，不删游标、不广播。演练用 `python3 "$H/herd-watchd.py" --once --dry-run "$P"`，不会发消息或消耗回执。

## 跨机、终端版和无人值守

`herd-layout` 和 `herd-run` 只控制本机 Herdr.app。其他环境保留原有的手动绑定方式，不把远端任务伪装成本地可见分屏。

- `HERDR_ENV=1` 且没有 `HC_TERMINAL_ID` 时用 `herdr --skill`。在专用可见分屏启动 Worker，按实际名字填写 `members`，例如 `"checker": {"machine":"cpu2","agent":"checker"}`。手动绑定不填 `argv`，在派工帖给可访问的任务书路径和读板命令。`hc` 后端按 `cpu2/checker` 寻址，旧版走 `herdr --machine cpu2`。混合组队先绑定本机，再补远端成员，最后开 watcher。
- 远端模型探针用 `herd-preflight cpu2 <cli:model>`。跨机共用一个公告板：把 `herd-post`、`herd-read` 放在板主机的 `~/herd/bin/`，从其他机器经 SSH 调用这两个脚本，正文用 `-` 走 stdin。watcher 若不在板主机，设置 `HERD_BOARD_HOST`、`HERD_ROOT` 和 `HERD_REMOTE_BIN`。拓扑图只读本机公告板。
- `HERD_BACKEND=auto|hc|herdr` 选派送后端，`HERD_DENY_PANES` 逗号分隔禁止派送的 ID，`HERD_INTERVAL` 调轮询秒数，`HERD_NOTIFY_CMD` 可选本机通知钩子。只有用户明确指定、与交互窗口分离的专用协调会话才用 `unattended`。本机自动布局始终 `notify`。

改编自 [ythx-101/herd-skill](https://github.com/ythx-101/herd-skill)（MIT）。
