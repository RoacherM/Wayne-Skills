---
name: pstack
description: "仅在用户输入 /pstack、$pstack 或明确要求用 pstack 时，按需调用原版的需求梳理、架构、讲解、指令审计和写作技能。讨论 pstack 本身不触发。"
disable-model-invocation: true
---

# pstack

`/pstack <子命令> [任务]`，Codex 用 `$pstack`。例如 `/pstack sharpen 让长会话打开更快`。用户直接描述任务时，选最贴切的一项。没有参数或收到 `help` 时，按下表介绍用法。`help <子命令>` 只解释该项。未收录的命令给出可用选项，不执行。

## 选择原文

原文根目录是 `~/.cache/wayne-skills/pstack/current/skills/`。先读取对应的 `<子命令>/SKILL.md`，按原文执行。下表只用于选路。依赖也从这个根目录读取，无需全局安装。文件缺失时说明具体路径，在 wayne-skills 仓库用 `node bin/wayne-skills.js update pstack` 修复后再读。只读请求只报告缺口。

| 子命令 | 何时用 | 同时需要的原文 |
|---|---|---|
| `reframe` | 找专业术语和跨领域类比，逐条核实出处后改写需求 | 无 |
| `sharpen` | 保持范围，补实方法、原始材料和验收证据，再改写提示词 | 无 |
| `architect` | 设计前追踪影响，比较两种接口和职责划分 | 设计复杂或有争议时读 `arena` |
| `in-your-own-words` | 用自己的话复述用户的目标和问题 | 无 |
| `how` | 读代码，讲机制、路径和归属 | 无 |
| `why` | 查提交和 PR，分清历史依据、推断和未知 | 无 |
| `teach` | 按对方的理解程度讲清一个系统或改动 | 分别执行 `how`、`why`，小问题按原文取舍。最后用 `unslop`，保留证据强弱 |
| `no-prose` | 审计给 Agent 的指令，把能执行的规则写成检查 | 读 `principle-encode-lessons-in-structure`。要做盲测再读 `poteto-mode/playbooks/eval.md` |
| `bro` | 把助手上一条回答用人话重说一遍 | 无 |
| `ketchup` | 只读回顾本对话的变化和待决定事项 | 只借用 `bro` 的语气 |
| `technical-writing` | 写或审技术文档、RFC、README 和 PR 描述 | 每篇都用 `unslop` |
| `unslop` | 去掉套话和 AI 腔，保留事实和原意 | 无 |

## 内部依赖和宿主差异

- Eval 引用 `arena/SKILL.md` 的 B、C 阶段。执行完整 arena 时，按阶段读 `principle-<名称>/SKILL.md`，四项分别是 `separate-before-serializing-shared-state`、`laziness-protocol`、`redesign-from-first-principles`、`prove-it-works`。二者提到的 Subagents 见 `poteto-mode/subagents.md`。这些资料只在对应步骤使用。
- 遵守当前授权、语言和仓库规则。Cursor 的 Task、`poteto-agent` 和模型配置用宿主允许的代理与模型替代。Subagents 中提到的 `setup-pstack`、`swarm`、`interrogate` 无需安装或启动。没有子代理时，`how` 可自己只读追踪，`teach` 可顺序查证。
- 图像工具和 `/visualize` 用宿主提供的等效能力。链接打不开就不引用，缺 PR 或图像时说明证据缺口。
- 只要求讨论或审计就不改文件。无法独立生成候选时说明没跑 arena。盲测需要隔离运行、可审计的本次记录和独立评判。条件不足就报告未验证的部分，保留未经验证的指令。
