# OpenRouter / ZenMux 设计解剖

来源：2026-11-27 用 headless Chromium CDP 在 1440×900 Light/Dark 下实测 openrouter.ai `/models`（List / `?fmt=table`）、`/rankings`、`/compare`，`getComputedStyle` 取值。ZenMux（zenmux.ai）入口触发反爬，按规定停抓，**没有实测数据**；下面凡标 ZenMux 的都只是待补项，不要凭印象补值。

## 1. 颜色

| 角色 | OpenRouter Light | OpenRouter Dark | data-ui 取值 |
|---|---|---|---|
| 页面底 | `#FCFCFE` | `#03080A` | 同 |
| 卡片 / 表面 | `#FFFFFF` | `#080F12` | 同 |
| 弱填充（分段槽、Treemap 底） | `rgba(3,8,10,0.03)` | `rgba(252,252,254,0.05)` | 同 |
| 悬停 | `rgba(3,8,10,0.02)` | `rgba(252,252,254,0.06)` | 同 |
| 细线 | `rgba(3,8,10,0.078)` | `rgba(252,252,254,0.078)` | 0.08 |
| 强线（hover 边框） | `rgba(3,8,10,0.14)` | `rgba(252,252,254,0.14)` | 同 |
| 主文字 | `#03080A` | `#FCFCFE` | Light 改 `#181818`（Zachary 规范） |
| 次文字 | `#505456` | `rgba(252,252,254,0.63)` | Light 改 `#6A6A6A`（Zachary 规范） |
| 弱文字 | `#8F9193` | `rgba(252,252,254,0.44)` | `#737577` / 0.5（对比度要 ≥ 4.5） |
| 强调色 | `#7624F4` grape | `#C8FF00` volt | 同，极性翻转 |
| 强调色微底 | `rgba(118,36,244,0.08)` | `rgba(200,255,0,0.08)` | 同 |
| 正向 | 文字 `#007544`，底 `rgba(0,191,111,0.08–0.10)` | 文字 `#34DFAA` | 同 |
| 负向 | 文字 `#BF0024` | `#FF2D55` | Dark 提亮到 `#FF5C7A` |

图表 12 色（`--chart-1..12`：`#0088FE #00C49F #FFBB28 #FF8042 #FF6347 #4682B4 #9ACD32 #DA70D6 #40E0D0 #FF69B4 #DAA520 #7B68EE`）只出现在图表里；Treemap 色块用 `color-mix(in oklab, var(--chart-N), black 10%)` 压暗保证白字可读。

## 2. 字体与数字

- OpenRouter 用 Plus Jakarta Sans；data-ui 按 Zachary 规范换成 Geist，保留 OpenRouter 的两个关键做法：
  - `body` 字重 **450**（介于 400 和 500），高密度表格清楚又不压迫。
  - `body` 全局 `tabular-nums`，价格、Token、延迟不切等宽字体也能纵向对齐。
- 字号：页面标题 24/600/-0.025em；区块标题 20→data-ui 18/600；分组 16/600；正文、表格、单位全部 14；徽章与超紧凑切换 12/500。
- OpenRouter 的 `--text-xs` 其实也是 14px，只靠 22.75px 行高区分；data-ui 统一 14px / 1.6。

## 3. 页面解剖

### `/models` 表格视图
- 工具栏一行，所有控件 32px 高：搜索框（flex:1）、排序下拉、变体下拉、`List | Table` 分段器。
- 模态 Tab 43px 高，`padding 8px 16px`，激活 2px 强调色底线；计数同字号弱化（`Text 477`）。
- 表格：表头 `Model Name / Weekly usage / Input / Output / Context / Latency / Throughput`，单位进表头，单元格 `$0.06`、`131,072`、`548ms`、`114 t/s` 右对齐；缺失 `—`；可排序列标题虚线下划线。
- 唯一的小徽章：折扣 `70% off`（12px/500，绿 8% 底，999px）和模态单字母方块 `T`。不给价格、上下文、tok/s 套胶囊。

### `/rankings`
- 图表区无外框、无网格线，Y 轴只留 4 个刻度文字。
- Leaderboard 双列（列间 80px、行间 20px），单行 50px，无框无底色：序号 · 20px 图标 · 名称（点状下划线）/ `by 作者` · 右侧 `77.2T tokens` / `↑24%`。
- 左侧锚点导航 200px，激活项强调色字 + 8% 强调色底。

### `/compare`
- 顶部三列模型选择卡（60px 高，8px 圆角，1px 细线），右侧 ⓘ ↗ × 三个 14px 图标；下方 32px Provider 下拉，单一供应商时禁用变弱。
- 右上 `Highlight best` 开关（36×20）+ `Add model` 主按钮。
- 分组标题（Overview / Pricing / Performance / Benchmarks）16px/600，吸顶。
- **桌面去卡片化**：移动端每格是小卡片，桌面端改成 `border-0 border-t`、`padding 12px 20px`；三列之间 12px 空隙让顶线断成三段，靠对齐而不是框来分列。每格左键（次文字）右值（主文字 450/500）。
- 布尔值渲染成绿色对勾图标，模态渲染成一排 18px 图标，不写文字。
- Highlight best 打开后，每行胜出格加 `rgba(0,191,111,0.10)` 底，文字色不变（data-ui 把胜出值改成 `--dui-pos` 文字色，便于黑白打印时仍可辨认）。

## 4. 与 Zachary Zhang 五模块的合并

| 模块 | 原文要求 | data-ui 落地 |
|---|---|---|
| 1 布局 | 不框套框、不写副标题与解释文字 | `noNestedBoxes`、KPI 卡网格检测、H1 下长段落检测；页眉只留等宽元信息 |
| 2 色彩 | 90:10、无渐变霓虹、标题深粗正文浅、留白 ×1.5 | 中性阶梯 + 单强调色；`colorRatio90_10`；页面 padding 40/32、区块间 48 |
| 3 字体网格图标 | Geist；18px 标题；#181818/#6A6A6A；4px 网格；圆角 8–40；18px 图标 1.5 描边 24 框 | 全部采用；圆角在小控件上保留 OpenRouter 的 4/6（< 8 是有意偏离，控件太小时 8 会显得肿） |
| 4 交互 | 次要操作按意图显示；菜单开/关延迟 + 安全三角 | `.dui-row-actions`；`.dui-menu` 120/220ms + `pointInTriangle` |
| 5 验收 | 以浏览器真实渲染为准 | `render-audit.mjs` 在渲染后 DOM 上判定 + 截图人工复核 + `compare-shots.mjs` |

## 5. ZenMux 待补

`/models`、`/benchmark`、`/analytics`、`/compare/claude-opus-4.7/gpt-5.5` 四页 Light/Dark 共 8 张未采集（headless 触发 CAPTCHA，按规定未绕过）。补抓需要可正常访问的环境；补到后在本节追加 token 表，并核对是否与 OpenRouter 的取值冲突。
