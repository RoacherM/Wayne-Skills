---
name: collab
description: >
  基于 Herdr（hc + herdr-app）原生通信的多窗口协作规范：拉起可见 Herdr 窗格或接管已有窗格、
  多 Agent 之间自由互相通信、Leader 实时监督与 steer 纠偏、独立验收收口。
  当用户要多窗协作、指挥或盯着 Codex/Paco/AGY/Claude 等窗口干活、及时 steer 纠偏、
  或让多个 Agent 互相讨论/交接时使用。只在当前页跑命令或操作单个分屏时用 herdr。
---

# Collab（Herdr 原生多窗协作）

完全基于 `hc` 与 `herdr-app` 原生能力协作——**不建公告板、不维护花名册、不起轮询守护进程**。
核心原则：**新起窗格全部可见、窗格之间自由直连通信、以磁盘真值为准及时 steer**。

如不确定本机 `hc` / `herdr-app` 精确参数，先跑 `hc --skill` 或 `herdr-app commands` 核对，不靠猜测。

## 1. 协作模式与启动入口

按任务形态随时切换，任务内聚适合单会话直通时不必硬拆多窗：

- **Leader 监督 + 实时 Steer**：主会话统筹范围、查磁盘真值、过程纠偏与最终验收，一个或多个 Worker 窗格专注执行。
- **多窗分工 + 自由互聊**：多个 Worker 各自负责独立模块，缺接口或交接时直接 `hc send` 找同行或 Leader，不等中间人转述。
- **Peer 对聊对齐**：已有多个窗格直接互发方案文件路径与反例，对齐即停手落盘。

具体用哪个 CLI 与模型由用户触发决定，均以本机最新可用模型和默认配置为准。**一律启动交互式会话**（绝不用 `-p` / `exec` 一次性模式），保证可看、可互发、可打断续跑：

| CLI | 交互式启动命令 | 注意事项 |
|---|---|---|
| Codex | `codex --no-daemon`（按需 `-m <model>`） | 默认沿用 `~/.codex/config.toml` 最新模型与 reasoning effort；`--no-daemon` 必填，否则命令绕过 `hc` |
| Paco | `paco` 或 `paco --model <provider/model>` | 用于 DeepSeek、MiniMax 等开源或外部模型；发往 Paco 窗格的跨窗消息一律用英文 |
| Antigravity | `agy`（按需 `--model <id>`） | 可用 `agy models` 查本机最新模型 ID |
| Claude Code | `claude` | 按本机默认配置启动 |

每个协作窗格默认**单会话专注交付**；除非用户或 Leader 明确安排，不在 Worker 内部擅自再嵌套派生子代理。

## 2. 开可见 Herdr 窗口与建联

**默认禁止隐身后台 Worker**：凡是新拉起的协作窗格，必须呈现在 Herdr 界面里，方便用户随时看状态与实时输出（只有用户明确说「后台跑、别开窗口」时才省略窗口标签）。

先用 `herdr-app ls` 和 `hc ls --table` 确认当前 `$HC_TERMINAL_ID` 所在的 `space_id`、`tab_id`、`pane_id` 以及已有目标窗格，按场景选择：

| 场景 | 开窗做法 | 效果 |
|---|---|---|
| **接管已有窗格** | 直接使用 `herdr-app ls` / `hc ls` 查到的终端 ID | 不重复开窗，不动无关分屏 |
| **多 Worker / 不挤乱当前页（默认）** | 第 1 个 Worker 只带 `--label herdr.space=<space_id>` 启动，Herdr 自动在该 Space 新建一个**可见协作 Tab**；命名 Tab 后，后续 Worker 同时带 `herdr.space` 和新的 `herdr.tab` 排进同一 Tab | 用户点 Tab 即可全景盯盘，侧边栏直观看到每个窗格的 `working` / `blocked` / `done` |
| **单 Worker 需左右同屏看** | 启动时同时带当前页的 `--label herdr.space=<space_id> --label herdr.tab=<current_tab_id>` | 直接出现在本页分屏里左右对照 |
| **跨仓库 / 远程机器** | 先 `herdr-app do space.new --name "<任务>" --machine <m> --folder <cwd> --focus false` 开独立 Space，再往里加 Worker（远程写 label 时去掉 `<machine>/` 前缀） | 独立空间隔离，不抢当前焦点 |

推荐用 `hc run --bg --keep` 搭配 `herdr.space` / `herdr.tab` 启动——**同时拥有可见 Herdr 窗格和原生父子监听（`hc wait --children`）**：

```sh
hc run --bg --keep --name impl --cwd /path/to/repo \
  --label herdr.space=<space_id> \
  -- codex --no-daemon "<首条任务书>"

# 核对返回的 first_message.sent；为 true 后再给 Tab 和 Pane 命名，方便用户一眼识别
herdr-app ls
herdr-app do tab.rename --id <new_tab_id> --name "collab-<任务>"
herdr-app do pane.rename --pane <pane_id> --name "impl-codex"
```

- 启动失败或 `first_message.sent` 为 `false` 时，先 `hc read <t>` 看屏幕原因（如信任提示或启动未就绪），处理后再发，不盲目重发。
- 若希望 Leader 退出后仍保留协作窗口给用户复盘，启动时加 `--outlive-parent`。
- 建好窗口后立刻告诉用户窗口在哪个 Space / Tab，并在**首条消息里互报通讯录**：写清全员终端 ID（如 `t2`、`t9`、`t10`）、各自职责、独占写入路径/分支、验收目标与费用上限，让参与方可以直接互相 `hc send`。

## 3. 自由互相通信与 4 条底线

不限制谁只能跟谁说话——Worker 缺接口可直接问同行，完工或卡住可直接通知 Leader 或下游；Peer 可直接多轮讨论。只守 4 条防撞车底线：

1. **写入边界不重叠**：同一份代码或文档同一时刻只归一个窗格写，其他窗格只读或走独立 worktree/分支，改完明确交棒。
2. **短话发消息，长文传路径，发后验回执**：`hc send --json <t> "[<SHA或主题>] ..."` 附具体文件路径与行号；长方案或大段日志落文件传路径（跨机用 `hc put <t> <file>`）；核对返回含 `started`；发往 Paco 窗格用英文。
3. **只发有信息增量的消息（防死循环乒乓）**：收到 `<hc from="tX">` 直接核对文件/代码真值再行动或回复；不需要对方继续动作时直接停手，**严禁为了礼貌互相回复「收到/明白/谢谢」**。
4. **2–3 轮不收敛即止损**：同一分歧互聊超 2–3 轮未达成一致，或一方开始构造脱离真实场景的过度防御/红队反例，立刻停手列出分歧与推荐方案，交 Leader 或用户拍板。

## 4. Leader 监督与实时 Steer

- **原生事件心跳（0 轮询）**：单目标挂单条后台 `hc wait <t>`，多子窗格挂 `hc wait --children any`。对方完工、阻塞、报错或发来 `<hc>` 消息会立刻唤醒；正常长跑默认每 180 秒触发一次 `timeout` 心跳。严禁写 `sleep` / `while` 轮询循环，一次工具调用只挂一条 `hc wait`。
- **以磁盘真值为准**：每次唤醒跑 `hc get <t>` + `hc read --lines 60 <t>` + `git status/diff` 或目标产物检查，不轻信屏幕自报摘要。
- **按程度分级动作**：

| 巡检观察到的信号 | 动作 |
|---|---|
| 正常推进 | 不插话，静默或 2 句简报，重挂 `hc wait` |
| 小尾巴 / 命名细节 | 记账攒批，等当前写入波次停稳再一次 `hc send`，不打断半截写入 |
| 明显跑偏 / 过度防御 / 超预算风险 | 立刻 `hc send --json <t> "[<SHA>] ..."` 附文件行号证据纠偏，并核对 `started` |
| 死循环 / 失控派生 / 改错范围 | 先 `hc interrupt <t>` 停当前回合 → `hc read` 确认停稳 → 再 `hc send` 重导（不直接杀进程） |
| `blocked`（权限 / `? question`） | 读屏并查代码真值，只把这 1 个挡路问题带推荐选项转交用户，严禁 `--force` 强穿 |
| 出现 `Compacting context` | 下一拍心跳重点复核硬约束（范围、预算、写入边界）是否丢失 |

## 5. 收口与验收

- Worker 报 `done` 只代表停手，不代表完工；Leader 独立验证产物、测试结果与费用账单后再向用户汇报。
- 收尾时仅按需 `hc kill` / `hc rm` 自己拉起的临时窗格，绝不关闭或接管用户原有分屏和手工 shell；保留协作现场供用户检视时直接告知窗口位置即可。
