# Corrections

保留当时发生的事，理解用户为什么这么选，让下一次协作更顺手。结合用户接受、修改和否定的做法检验你的理解。遇到反例时，修正原来的判断。

## 当用户纠正你、说「记一下 / log this」，或你踩到值得复盘的环境/自身错误时

1. **分开记事实和推断**。先读 `~/.agents/MEMORY.md` 和当前仓库的 `AGENTS.md`，对照相关记录。写清当时的目标、你的做法，以及用户或环境的反馈。把你推测的原因留在正文里，说明下次能怎样验证。只有用户明确表达、环境实证或多次交互支持的做法才写进 `rule`，一次选择不自动变成通用要求。
2. **仅限当前仓库 → 直接改本仓 `AGENTS.md`**：写进当前打开仓库的 `AGENTS.md`（对应章节或 `## 教训`），随任务改动一并提交。
3. **跨仓库经验 → 投递单文件到 `inbox/`（严禁从业务仓跨界直改 `wayne-skills` 或 `~/.agents/MEMORY.md`）**：
   新建唯一命名的卡片 `~/.agents/corrections/inbox/<YYYYMMDD-HHMMSS>-<slug>-<pid>.md`（目录不存在先 `mkdir -p`），物理避免多 Agent 并发覆写：

   ```markdown
   ---
   target: MEMORY.md#编码与验证
   rule: - **短标题** 在什么情况下怎么做，写明已知的理由。
   ---

   ## 触发
   当时要解决什么问题，我做了什么，用户接受、修改或否定了什么。

   ## 分歧
   我原先的假设与用户实际反馈有哪些出入。

   ## 我的理解，待后续反馈检验
   哪个原因可能解释这些选择？下次怎么做，出现什么反馈时需要修正判断？
   ```

   `target` 按层级三选一：
   - `MEMORY.md#<界面与原型|编码与验证|文档与沟通|环境与配额>`：个人工作习惯与跨项目偏好。
   - `vibe-coding`：跨仓库通用编码规范或工程流程。
   - `AGENTS.md`：所有任务的底层原则（极少改动，保持极简短语且不耦合具体 Skill 名）。
   - 若新规则会推翻既有原则或涉及产品取舍，改放 `~/.agents/corrections/open/` 并在当轮直接问用户。

## 汇总合入（收口或维护 `wayne-skills` 时执行）

```bash
W=~/Desktop/Projects/sides/wayne-skills/bin/wayne-skills.js
node "$W" inbox           # 列出 inbox/ 中待合入的纠偏卡
node "$W" inbox --apply   # 加锁合入 MEMORY.md#<小节>（自动去重、同步 global/MEMORY.md 与 ~/.agents/MEMORY.md，归档至 promoted/）
```

`target` 为 `vibe-coding` 或 `AGENTS.md` 的卡片在 `--apply` 时保留在 `inbox/` 供人工审阅合入，防止核心常驻规则自动膨胀；合入完在 `wayne-skills` 仓库提交即可。
