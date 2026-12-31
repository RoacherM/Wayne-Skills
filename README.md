# Wayne Skills

[`global/skills.json`](global/skills.json) 记录由 `bin/wayne-skills.js sync` 管理的全局技能。仓库还保留部分可手动使用的工具。

## 本仓库的 skill

| skill | 做什么 | 依赖 |
|---|---|---|
| `terminal-diagrams` | 用户在终端里读回复时，agent 不发 ```mermaid 源码，而是用 `mmd2txt` 渲染成框线字符图再贴 | [`mmd2txt`](https://github.com/RoacherM/mmd2txt)，`npm install -g github:RoacherM/mmd2txt` |
| `ub-mode` | 写代码、改代码时用三件外部量具打分（`crapper` 复杂度×覆盖率 CRAP < 10、`dryer` 结构重复、`mutator` 变异测试）加本地跨语言静态门禁 `ub check`（Python/JS/TS/Rust 测试诚实度与静默空返回兜底）。上游三件套是 Uncle Bob 的 [crapper](https://github.com/unclebob/crapper) / [dryer](https://github.com/unclebob/dryer) / [mutator](https://github.com/unclebob/mutator)（0BSD），原样内置在 `skills/ub-mode/tools/`（`vendor.sh` 可直接同步上游）；`check` 独立放在 `skills/ub-mode/check/`，`scripts/ub` 共用 `~/.cache/ub-mode` 里的单一 uv Python 环境并附带 Python `.venv` 预检 | [uv](https://docs.astral.sh/uv/)、Python 3.11–3.14（uv 会自己下载） |
| [`collab`](skills/collab/SKILL.md) | 基于 Herdr（`hc` + `herdr-app`）原生通信的轻量多窗协作：拉起可见窗格/专属协作 Tab、自由互相通信、Leader 实时监督与 steer、独立验收；无公告板与轮询守护进程 | 本机 Herdr.app 与 `hc` |
| [`herdr`](skills/herdr/SKILL.md) | 操作分屏和终端。在 Herdr.app 里让 Agent 用右下角的 Terminal 跑脚本、测试和构建，可以直接看输出、退出码和历史 | Herdr.app + 同仓 `herd`；旧终端版用 `herdr --skill` |
| [`herd`](skills/herd/SKILL.md)（仅仓库） | 协调多个 Agent。原对话在左，右侧按分工竖排，共用底部 Terminal。公告板记录派工、求助、交接、打回和交付，支持跨机协作。改编自 [ythx-101/herd-skill](https://github.com/ythx-101/herd-skill)（MIT） | Python 3.11+；自动分屏需要本机 Herdr.app、`hc` 和 zsh |
| [`implicit-state-machines`](skills/implicit-state-machines/SKILL.md)（仅仓库） | 沿指定流程找出卡住、重复执行或丢数据的路径，给出复现步骤和证据。修复后复验正常操作和失败后的恢复过程 | 无 |
| `deslop`（仅仓库） | 给已有中文文本去 AI 味：删空话、模板句、翻译腔，理顺主语、术语和段落，保留原意和事实 | 无 |
| [`unslop-ui`](skills/unslop-ui/)（仅仓库） | 保留网页快照、设计案例和改版演示视频工具，默认不装入全局。原作者 [Damir Sokolovsky](https://github.com/heydamir/unslop)，CC BY 4.0 | 快照和视频需要 Playwright + Chromium，视频另需 ffmpeg |
| [`pstack`](skills/pstack/SKILL.md) | 一个显式入口，按需读取 Lauren Tan 的 12 个原版技能 | 首次同步需要 Git 和 GitHub 访问。部分任务需要网页、提交记录或独立模型 |
| `vibe-coding` | 通用编码与项目工程规范：代码品味（按概念拆文件、无 boolean 开关、信任边界校验、删旧路径）、两级验证（`oxlint` / `ruff` / `shellcheck` 毫秒级静态快检 + `ub-mode` 结构与变异门禁）、目录边界（`code / test / dev / probe / bench`）、极简仓库 `AGENTS.md` 模板、活文档与接口设计（OpenAPI + Cloudflare Nimbus）、统一评审规则与评审执行器（`scripts/review.sh` + 门禁钩子）、以及 Issue 自动修复 5 步闭环（附 `scripts/doc-lint.mjs`） | Node.js ≥ 20；`npm i -g oxlint`、`uv tool install ruff`、`brew install shellcheck` |
| `nowledge-mem` | 用 `nmem` 命令行读写 Nowledge Mem：开工读上下文、搜记忆和对话、存结论；后台 LaunchAgent 每 10 分钟同步 6 个 coding agent 的对话 | Nowledge Mem Desktop（自带 `nmem`）；没有 Desktop 的机器由 `global/nowledge/apply.sh` 用 uv 装 `nmem-cli` 0.10.112 |

## 在 Herdr.app 查看 Herd 通信

在主会话里说「用 herd，右边一人做回放器，一人准备音频样例，脚本放下面跑」。只想看测试过程，直接说「在右边跑 npm test，不开 Agent」。分屏和派工不依赖 Mod。

接入 [统一评审](skills/vibe-coding/SKILL.md#统一评审规则) 的仓库用 `herd-run -- scripts/review.sh …`。`precheck` 在共用 Terminal 显示检查输出，`start` 把评审排在现有 Worker 和 Terminal 之间，`confirm` 只开指定的复核分屏。评审结束后在同一 Terminal 用 `wait` 和 `verify` 收集、校验报告。Herdr.app 外仍按原方式写日志。

要看谁在和谁通信，可单独安装 [Herd Communication Graph](skills/herd/mods/wayne-herd/) 到 Herdr.app。`sync` 不改 Herdr 配置。首次安装在仓库根目录运行以下命令，目标已存在时先核对版本，不覆盖：

```sh
dest="$HOME/.config/herdr-app/mods/wayne-herd"
test ! -e "$dest" && test ! -L "$dest" &&
  cp -R skills/herd/mods/wayne-herd "$dest" &&
  herdr-app check "$dest"
```

在 `herd-layout` 创建分屏的那一页按 `⌘⇧P`，搜「Herd: Communication Graph」。图随当前页和公告板更新，不用选目录。箭头指向收件人，数字是这个方向的消息数，最新一条消息的所有连线高亮。图只读本机花名册、公告板和派送记录，不采集各自的会话，也不另起服务。

## pstack 用法

在本仓库运行 `node bin/wayne-skills.js sync` 后，Claude Code 用 `/pstack`，Codex 用 `$pstack`。输入 `/pstack help` 查看[完整用法](skills/pstack/SKILL.md)。全局只增加 `pstack`，例如重述上次回答用 `/pstack bro`。

| 任务 | 子命令 | 示例 |
|---|---|---|
| 澄清需求、设计 | `reframe`、`sharpen`、`architect`、`in-your-own-words` | `/pstack sharpen 让长会话打开更快` |
| 理解系统、审计指令 | `how`、`why`、`teach`、`no-prose` | `$pstack teach 这个仓库如何同步技能，为什么这样设计？` |
| 沟通、写作 | `bro`、`ketchup`、`technical-writing`、`unslop` | `/pstack ketchup` |

每次 `sync` 检查 [cursor/plugins 的 pstack 原目录](https://github.com/cursor/plugins/tree/main/pstack)（[MIT](skills/pstack/LICENSE)）。`node bin/wayne-skills.js update pstack` 可单独刷新。没有后台任务。上游目录未变且本地校验通过时跳过下载正文。版本、提交和文件摘要记录在 `~/.cache/wayne-skills/pstack/current/source.json`。

依赖跟随[所选文件](skills/pstack/scripts/selection.mjs)一起更新。`teach` 复用 `how`、`why` 和 `unslop`，`technical-writing` 复用 `unslop`，`ketchup` 借用 `bro` 的语气。`architect` 和 `no-prose` 还用到内部的 `arena`、5 条原则、Eval 手册和 Subagents 小节。没有独立模型和试验记录时，无法完成完整盲测。

同步在临时目录校验文件、名称、相对链接和具名技能引用，通过后整体切换。断网或校验失败时，`sync` 提示原因并沿用完整缓存。首次安装失败或显式 `update pstack` 失败会返回非零退出码。上游新技能不会自动进入清单。

## 全局 skill 清单

`global/skills.json` 默认管理 7 个仓库软链、3 个远程技能和 1 个本机外部技能，也支持 `guides` 和 `files`。

| 类别 | `~/.agents/skills/<name>` 是什么 | 怎么更新 | 现在有 |
|---|---|---|---|
| `links` | 软链到本地仓库（相对路径指本仓库，`~/` 指 home） | 改仓库就生效 | `collab`、`herdr`、`vibe-coding`、`ub-mode`、`nowledge-mem`、`terminal-diagrams`、`pstack` |
| `external` | 本机应用或 CLI 自带的外部技能，缺失时提示安装命令 | 各自维护 | `ego-browser`（ego-lite） |
| `remote` / `guides` | skills CLI 从 GitHub / 网站拷来的副本及可选本地指南入口 | `update` | `skill-forge`（`anthropics/skills` 的 `skill-creator`）、`lark-doc`、`lark-shared` |

```bash
W=~/Desktop/Projects/sides/wayne-skills/bin/wayne-skills.js
node $W sync            # 装齐清单里缺的，给本机有的 agent 建链接；可以反复跑
node $W sync --prune    # 同上，再列出清单外的 skill（只列，不动）
node $W sync --prune --yes   # 移除清单外的软链，将清单外的实体目录移到 ~/.agents/backup/sync-<时间>/
node $W update          # 刷新已安装的 pstack、远程技能和配套文件
node $W update pstack   # 只刷新 pstack 原文及其内部依赖
```

换机器时，把仓库克隆到 `~/Desktop/Projects/sides/wayne-skills`，运行 `sync`。

共享版使用 `skill-forge`，Codex 内置版保留 `skill-creator`。清单中的 `{ "name": "skill-creator", "as": "skill-forge" }` 让安装器从 `anthropics/skills` 按原名拉取，安装到 `~/.agents/skills/skill-forge`。缺失时运行 `sync` 补回，单独更新用 `node "$W" update skill-forge`。

`guides` 给两个远程技能指定了本地入口，分别是 [NSH 开发](global/guides/nsh.md) 和 [NSH 界面设计](global/guides/nsh-design-guides.md)。修改入口后运行 `node "$W" sync`。更新官方资料用 `node "$W" update nsh nsh-design-guides`。两条命令都将本地内容写入安装目录的 `SKILL.md`，保留官方的 `upstream.md` 和 `references/`。指南内的相对链接从安装目录解析。

增删全局 skill 时，先改 `global/skills.json`，运行 `sync --prune` 查看清单外的技能。其他工具安装的技能也会出现在这里。只有列出的技能全部都要移除时才加 `--yes`，要长期保留的外部技能可登记到 `external`。

各 agent 读哪里：

| agent | 读哪里 | sync 做什么 |
|---|---|---|
| Codex、Pi、Epi、Factory Droid | `~/.agents/skills` | 什么都不用 |
| Claude Code | `~/.claude/skills` | 有 `~/.claude` 才建软链 |
| Grok | `~/.grok/skills` | 有 `~/.grok` 才建软链 |
| Antigravity | `~/.gemini/config/skills` | 有 `~/.gemini/antigravity` 才建软链 |

不要直接跑 `npx skills add` 不带 `-a`，也不要跑 `npx skills update -g`：这两种情况下 skills CLI 会把 skill 装给所有「home 下有目录」的 agent，并给每个 agent 新建 `skills` 目录，下次更新又把这些目录当成已安装的 agent，目录越积越多（2026-09-29 清掉过 52 个）。安装器只传 `-a codex`（只写 `~/.agents/skills` 那一份），链接自己建。

## 全局 AGENTS.md 与 MEMORY.md

`bash global/link.sh` 将规则复制到 `~/.agents/`，再把本机 Amp（`~/.config/amp/AGENTS.md`）、Claude Code、Codex、Pi、Factory Droid、Grok 和 Gemini 的指令入口链接到同一份 `AGENTS.md`。修改源文件后重新运行，另开会话读取新规则。脚本不修改云端设置。

- [`global/AGENTS.md`](global/AGENTS.md) 是本机各 Agent 共用的工程与协作原则，涵盖目标理解、设计、执行、验证和协作。
- [`global/MEMORY.md`](global/MEMORY.md)（拷到 `~/.agents/MEMORY.md`，按需读取）：按 `界面与原型 / 编码与验证 / 文档与沟通 / 环境与配额` 四节沉淀个人工作习惯与跨项目历史纠偏记录，避免常驻规则越积越重。
- **多 Agent 并行无锁纠偏收件箱**（[`global/corrections/`](global/corrections/)）：各分屏/业务仓遇到跨仓纠偏时，只往 `~/.agents/corrections/inbox/<时间>-<slug>-<pid>.md` 投递独立卡片，不越界直改 `MEMORY.md`；统一用 `wayne-skills inbox [--apply]` 加锁去重合入 `global/MEMORY.md` 与 `~/.agents/MEMORY.md` 并归档至 `promoted/`（`AGENTS.md` 与 `vibe-coding` 卡片保留待人工审阅）。

```bash
bash global/link.sh                     # 安装或刷新 7 个本机入口，准备 ~/.agents/corrections/{inbox,promoted}
bash global/link.sh --remove            # 清理上述副本与指向 AGENTS.md 的软链（.bak 备份与 inbox/promoted 记录不动）
node bin/wayne-skills.js inbox          # 查看并行会话投递的待合入纠偏卡
node bin/wayne-skills.js inbox --apply  # 合入 MEMORY.md#<小节> 卡片、同步 ~/.agents/MEMORY.md 并归档到 promoted/
```

## Claude Code 设置

`global/claude/` 只放自己改过的 Claude Code 设置，换机器后跑一次就同步：

| 文件 | 内容 |
|---|---|
| `settings.json` | 自动 compact 窗口 400k；关遥测、错误上报、`/bug`、非必要流量；状态栏；跳过危险模式确认；启动时不开远程控制 |
| `statusline.sh` | 状态栏：模型 · 目录 · git · 上下文占比 · 5h/7d 限额和重置倒计时，依赖 `jq` |

```bash
bash global/claude/apply.sh            # 把 settings.json 合并进 ~/.claude/settings.json（原文件留作 .bak-时间），再拷 statusline.sh；重启 Claude Code 生效
bash global/claude/apply.sh --check    # 只看哪些键不同，不改文件
```

合并只覆盖仓库里列出的键，`env` 里的其他变量保留。模型列表、`ANTHROPIC_*`、`CLAUDE_CODE_MODEL_CAPABILITIES`、`model`、`effortLevel` 由 magpie 写，herdr 的 `SessionStart` 钩子由 herdr 写，都不放进仓库。在本机改了这几项后，同步改仓库里的 `settings.json` 再提交。

## Nowledge Mem

长期记忆统一走 `nowledge-mem` skill 和 `nmem` 命令行，不再用 Nowledge Mem 官方给每个工具各装一个的插件——不要装它们，会和这里的 skill、后台同步重复。

```bash
node bin/wayne-skills.js sync        # skill 软链进 ~/.agents/skills，各 agent 按 description 自动触发
bash global/nowledge/apply.sh        # 确认 nmem 可用，装 LaunchAgent：每 10 分钟同步 6 个 agent 的对话
bash global/nowledge/apply.sh --check    # 只看状态：nmem、doctor、plist、job、日志最后 5 行
bash global/nowledge/apply.sh --remove   # 卸载 LaunchAgent（日志保留）
```

同步日志在 `~/Library/Logs/nmem-capture.log`。换机器时在 `sync` 之后跑一次 `apply.sh` 就齐了。历史对话全量回填是一次性手动操作：`nmem t sync --from <工具名> --all-projects --apply`（不带 `--limit`）。

## 本地开发

```bash
git clone https://github.com/RoacherM/Wayne-Skills ~/Desktop/Projects/sides/wayne-skills && cd ~/Desktop/Projects/sides/wayne-skills
node bin/wayne-skills.js sync                     # 本仓库的 skill 软链进 ~/.agents/skills，改 SKILL.md 即生效
npm test                                          # 安装器、Nowledge、doc-lint 与统一评审脚本测试（Node ≥ 22）
node dev/check-nsh.mjs                            # 用 PATH 中的 nsh 在临时项目检查、构建和测试两份指南里的示例
node dev/check-nsh.mjs /path/to/nsh               # 指定另一版 CLI 复测，离线时可设置 NSH_TSC 指向 TypeScript 7 编译器
```

加新 skill：建 `skills/<name>/SKILL.md`（可带 `evals/evals.json`），在 `global/skills.json` 的 `links` 里加一行，跑 `sync`。

## License

MIT
