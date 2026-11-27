---
name: data-ui
description: 做干净的技术风数据页面（OpenRouter / ZenMux 那种），数字、图表、画面为主，文字极少：HTML 数据汇报、迁移对账台账、模型 / 价格 / 延迟 / 吞吐量对比、排行榜、A/B 评测页、视频或图片前后对比预览页。自带 Geist + 90:10 中性色 token、开放式无外框组件（表格、无框图表、视频 A/B 舞台）、单文件打包，以及无头浏览器渲染门禁（嵌套框、4px 网格、彩色胶囊、对比度、文字预算）和前后截图对比板。用户要「做个数据页 / 对比页 / 台账 / 排行榜 / 汇报 HTML / 成片前后对比」、要 OpenRouter 或 ZenMux 风格、或把已有数据页改干净时使用。Build clean, figure-first data pages in the OpenRouter / ZenMux style — HTML reports, reconciliation ledgers, model / price / latency / throughput comparisons, leaderboards, A/B eval and video before/after preview pages — with tokens, open components, frameless charts, a media A/B stage, single-file packing, a headless render-audit gate and before/after compare boards. 与 unslop-ui 的边界：unslop-ui 管任意界面的审美方向与去 AI 味；本 skill 只管以表格、数字和对比为主体的数据页，规则是量化门禁，不做品牌方向探索。
---

# data-ui

把一份数据（JSON、CSV、表格、日志、成片）做成可以直接打开的单文件 HTML 预览页，看起来像 OpenRouter `/models`、`/rankings`、`/compare`：大面积中性色、一个强调色，**主角是数字、图表和画面，文字只做 2–6 字的短标签**，没有框套框和彩色胶囊。

交付的永远是**浏览器真实渲染通过门禁的单文件 HTML**，不是代码片段，也不是「理论上符合规范」。

## 工作流

1. **读数据，定主角。** 先回答：这页要让人一眼看到哪 1–3 个数？哪一列是比较的对象？用用户的原词命名列和单位。
2. **从模板起步**，不要从空白写：
   - 台账 / 对账 / 清单类 → `assets/templates/ledger.html`
   - 多对象并排对比、A/B、价格延迟吞吐 → `assets/templates/compare-arena.html`（含双列排行榜）
   - 视频 / 图片前后对比、成片评测 → `assets/templates/media-ab.html`（指标带 + A/B 舞台 + 无框图表 + 版本矩阵 + 缩略图格）
   - 几十条视频逐条质检 → `assets/templates/workbench.html`（`.dui-workbench`：左侧紧凑清单、右侧吸顶 A/B 舞台，点行 `ab.load`，问题标点点开抽屉）；不要做万像素长的堆叠卡片墙
   把模板复制到工作目录，`<link>` / `<script src>` 指向 skill 的 `assets/`（相对或绝对路径都行），替换数据数组和 `rowHTML`。
3. **打包**成单文件（内联 CSS、JS、Geist 字体）：
   ```bash
   S=~/.agents/skills/data-ui/scripts
   node $S/pack-html.mjs page.html -o page.packed.html
   ```
   远程 URL（CDN、Google Fonts、图床）会被拒绝，页面必须离线可开。视频默认内联（单个 > 2 MB 拒绝）；视频大时加 `--allow-local-media`，`<video src>` 保留为相对输出文件的路径（如 `./media/v2.mp4`），交付时连同 media 目录一起给。Chrome 无头不解 H.264 时用 WebM（VP9）预览。媒体路径写在 HTML 标签里，不要在 JS 字符串里拼（pack-html 只改标签）。
   两种交付形态：① 单文件 `pack-html.mjs`（视频内联，或 `--allow-local-media` 带 media 目录）；② 本机 HTTP 视频流服务（`127.0.0.1` + `/api/play` 支持 Range，页面用 `ab.load` 按需换片）。门禁对 `file://` 和 `127.0.0.1` / `localhost` 任意端口放行，外网 `http(s)://` 仍报 error。
4. **渲染门禁**（必须 0 error，Light/Dark 1440×900 + Light 1024×800 各跑一遍）：
   ```bash
   node $S/render-audit.mjs page.packed.html --out-dir .scratch/audit
   ```
   退出码 0 = 通过，1 = 有 error，2 = 用法或浏览器错误。逐条修 `✗`，`!` 是 warning 也要看。然后**亲眼看** `.light.png` / `.dark.png`：门禁抓不到的对齐、留白、文案问题以截图为准。
5. **前后对比**（改已有页面时必做）：
   ```bash
   node $S/compare-shots.mjs Original=old.html "Iter 1=page.packed.html" --out-dir .scratch/compare
   ```
   支持 `.html`、`http://127.0.0.1` URL 与 `.png`。默认按 `16:10`（`1440×900` 首屏）等高裁剪对比，加 `--full` 看整页长图；产出 `compare.light.png` / `compare.dark.png` 与可交互 `compare-board.html`（Viewport/Full 与明暗切换）。把 PNG 给用户看。
6. 交付时报告：文件路径、门禁结果（errors / warnings）、对比图路径、还没验证的地方。

脚本只用 Node 内置模块 + 本机 Chrome（优先 Google Chrome，才有 H.264 解码，真 .mp4 不黑帧；其次 chrome-headless-shell，`DATA_UI_CHROME` 可指定）；截图前自动把无 poster 的暂停 `<video>` seek 到约 10% 处，`scripts/peaks.mjs` 用 `ffmpeg` 预提取 0..1 音频峰值 JSON（零外网请求、离线可画波形）。每次用临时 `--user-data-dir` 无头启动并在结束时杀掉进程，不弹窗、不装 npm 包。

## 规范零：文字预算

- 一屏的主角是数字、图表、画面。标签 2–6 个字（「质量分」「单片成本」「渲染」），不写句子。
- 正文 `<p>` ≤ 45 字；表格单元格 ≤ 28 字，超过就截断加 `title`，全文进抽屉。
- 长段文字（≥ 24 字的非数字文本块）的数量不能多于数字和图表的数量。
- 说明、方法论、注释放 `.dui-drawer` 或干脆不写；数字和图形要能自己解释。
- 门禁 `textBudget` 会逐条检查，抽屉和浮层豁免。

## 规范一：开放画布，零嵌套框

- **禁止框套框**：卡片里不放带边框、阴影或底色的子卡片。分组靠对齐和留白，必要时一条 1px 细线。
- **禁止带框 KPI 卡片网格**（6 格 KPI 卡是最常见的 AI 味）。改用 `.dui-comp-strip`：无外框大号数字 + 6px 分布条。
- **页眉只留两行**：H1 + 一行等宽元信息 `.dui-meta`（来源 · 版本 · 范围 · 时间）。不写教学式副标题，不解释界面怎么用。
- 唯一的结构线是 `1px solid var(--dui-line)`（Light `rgba(3,8,10,0.08)` / Dark `rgba(252,252,254,0.08)`）。表格只要行底线，没有竖线、没有外框。
- 抽屉、菜单、弹层是浮层，允许有边框和阴影；浮层里面同样不套框。

## 规范二：90:10 中性色 + 单一极性强调色

| 角色 | Light | Dark |
|---|---|---|
| 页面底 `--dui-bg` | `#FCFCFE` | `#03080A` |
| 表面 `--dui-surface` | `#FFFFFF` | `#080F12` |
| 主文字 `--dui-fg` | `#181818` | `#FCFCFE` |
| 次文字 `--dui-fg-2` | `#6A6A6A` | `rgba(252,252,254,0.63)` |
| 弱文字 `--dui-fg-3` | `#737577` | `rgba(252,252,254,0.5)` |
| 强调色 `--dui-accent` | `#7624F4` | `#C8FF00` |
| 强调色上的字 `--dui-on-accent` | `#FCFCFE` | `#03080A` |
| 优胜 / 正向 `--dui-pos` · `--dui-pos-bg` | `#007544` · `rgba(0,191,111,0.10)` | `#34DFAA` · 同 |
| 负向 `--dui-neg` | `#BF0024` | `#FF5C7A` |

- ≥ 90% 面积是中性色；强调色 ≤ 10%，只给：当前 Tab 底线、主按钮、开关开启态、当前筛选的数字。
- 强调色在 Light/Dark 间**翻转极性**（紫 ↔ 荧光黄绿），不是同一个颜色调暗。
- **状态不用彩色胶囊**：`.dui-status` = 6px 语义圆点 + 素净文字。门禁对 ≥ 3 种色相的文字标签直接报 error。
- 禁渐变、禁发光（彩色阴影、text-shadow）、禁霓虹大色块；图表配色放在 `[data-dui-chart]` 容器里，门禁会豁免。
- 弱文字用 `#737577` 而不是 OpenRouter 的 `#8F9193`：后者在 `#FCFCFE` 上只有 3.2:1，不过 4.5:1。

## 规范三：字体、数字、网格、图标

- **Geist** 优先，中文回落 PingFang SC / 微软雅黑；等宽用 Geist Mono（ID、元信息、路由）。字体文件在 `assets/fonts/`（OFL），pack-html 会内联。
- `body { font-weight: 450; font-variant-numeric: tabular-nums; }`。标题 600，正文 450，强调值 500。
- 字号阶梯：12 caption · 14 正文 · 16 分组标题 · 18 区块标题 · 24 页面标题 · 32 大数字。
- **数值与单位分层**：`$8` 用 14px/500 主色，`/ M tokens` 用 14px/450 次色，同基线 `inline-flex; align-items: baseline; gap: 4px`。
- **表格把单位收进表头**（`Input $/1M`、`Throughput tok/s`），单元格只放右对齐纯数字；缺失一律 `—`。
- **4px 网格**：所有 padding / margin / gap 都是 4 的倍数（4 8 12 16 20 24 32 40 48 64），只有 1px 细线和 2px 控件内衬例外。用 `--dui-1 … --dui-16`，不手写 6px、10px、14px。
- 圆角：4（小控件内块）· 6（按钮输入框）· 8（卡片、选择卡）· 12（浮层）。文字元素不用 999px。
- 图标：18px 字形、1.5px 描边、放进 24×24 透明框（`.dui-icon`）。`DataUI.icon(name)` 内置 search / copy / check / close / external / info / sun / moon / more / chevron / plus / arrowRight / play / pause / muted。

## 规范四：组件（`assets/components.css` + `components.js`）

| 组件 | 用途 | 关键点 |
|---|---|---|
| `.dui-comp-strip` · `.dui-figure` · `.dui-dist` | 页首指标带 | 无框大数字；6px 分布条每段是 `button[data-dui-filter]`，点击即筛选表格，再点取消 |
| `.dui-tabs` · `.dui-tab` | 44px 底线 Tab | 2px 强调色指示条；计数用 `<small>` 弱化，不套胶囊 |
| `.dui-search` | 32px 搜索框 | 左侧 24px 图标框，右侧 `<kbd>/</kbd>`，按 `/` 聚焦 |
| `.dui-select-wrap` + `.dui-select` | 排序 / Provider 下拉 | 32px，单一供应商时 `disabled` 自动变弱 |
| `.dui-segmented` | List/Table、Linear/Log | 2px 内衬槽，激活块 `aria-pressed="true"` |
| `.dui-table` | 开放细线表 | 吸顶表头；`th[data-key] > button` 可排序（`aria-sort`，虚线下划线）；`td.num` 右对齐；行高固定 48px，长文本截断 + `title`，详情进抽屉 |
| `DataUI.meterHTML(v, max)` | 单元格内联比例条 | 数字 + 48×4px 条 |
| `DataUI.routeHTML(from, to)` | 血缘 / 迁移路由 | `01a18c9c w1 → 01a1e4e1 w3`，等宽，虚线下划线链接 |
| `DataUI.statusHTML(tone, text)` | 状态 | tone: pos / neg / warn / info / idle |
| `DataUI.deltaHTML(ratio)` | 涨跌 | `↑24%` 绿 / `↓11%` 红，只着文字色 |
| `.dui-drawer` | 行详情 | 点行打开，Esc / 遮罩 / 关闭钮关闭 |
| `.dui-arena` | `/compare` 矩阵 | 吸顶选择卡 + Provider 下拉；每行 `repeat(var(--cols),1fr)`、列间 12px 空隙把 1px 顶线断开成段；`data-best` + 「Highlight best」开关 → 10% 绿底 |
| `DataUI.rangeHTML(lo, hi, axis)` | P50–P95 | 共享坐标轴的范围条 |
| `DataUI.bestIndex` · `multipleOf` | 优胜与倍数 | `bestIndex(values,'min' / 'max')`；`multipleOf(v,best)` → `2.4×` |
| `.dui-rank-list` | 双列排行 | 按列填充 1–5 / 6–10；序号、20px 标记、点状下划线名称、右侧用量 + 涨跌 |
| `.dui-menu` | 桌面多级菜单 | 见规范五 |
| `DataUI.stackedBarChart(el, opts)` | 无框堆叠柱 | `{ series:[{name,values}], categories, scale:'linear' / 'log', height }`；3–4 条淡刻度、悬停读数、Linear/Log 切换，自动加 `[data-dui-chart]` |
| `DataUI.sparkHTML(values)` | 内联柱形趋势 | 40×14，最后一根用强调色 |
| `DataUI.barListHTML(items)` | 横向比例排行 | `{label,value,delta,better}`；第一名用强调色 |
| `.dui-media-ab` + `initMediaAB` | 视频 / 图片 A/B 舞台 | `data-aspect="16:9"` / `"9:16"`；`2-Up` 并排同步 · `Wipe` 拖拽卷帘 · `Hold A` 按住看基准；统一播控条：播放（Space）、自定义细线 `ScrubBar` + Canvas 2D 波形（参考 elevenlabs/ui MIT，无原生 `controls`/`range`）、`-1f`/`+1f`（←/→，1/30s）、0.5×/1×、音轨单选 `B | A | 静音`（`audioLabels` 可改名，切换音轨自动切 `peaksB`/`peaksA` 波形）；`ab.load({ srcA, srcB, ..., audioLabels, peaks, peaksA, peaksB, markers, onMarker })` 与 `ab.setPeaks`；`markers` 画 6px 可点标点、状态槽 ≤ 14 字；`.dui-workbench-stage` 内 9:16 限高保首屏完整 |
| `.dui-workbench` | 视频质检双栏工作台 | 左 `380px–420px` 清单 + 右吸顶 `.dui-media-ab`；窄屏单列，舞台在上；长段质检详情进 `.dui-drawer` |
| `.dui-media-grid` · `.dui-thumb` | 缩略图格 | 悬停静音循环播放；下方只放数字 + 涨跌 |
| `DataUI.deltaHTML(r, { better })` | 方向 | 成本、耗时用 `better:'down'`，下降显示为绿色 |

`DataUI.initDataUI()` 一次接好：主题切换（`[data-dui-theme]`，记在 localStorage）、复制微反馈（`[data-dui-copy]`）、Highlight 开关（`[data-dui-highlight="#arena"]`）、安全三角菜单、抽屉、所有 `.dui-media-ab` 与 `.dui-thumb`。表格用 `ui.table({ table, scope, search, rows, filters, rowHTML, detail, drawer, searchFields, idField, defaultSort })`（多表同页传 `scope` 隔离筛选），`[data-dui-filter]` 的 Tab、大数字和分布条共用同一筛选状态；`[data-dui-count]` 显示当前行数。完整片段见 [references/component-recipes.md](references/component-recipes.md)。

## 规范五：按意图显隐 + 安全三角菜单

- 行级次要操作（复制、外链、移除）放 `.dui-row-actions`：默认 `opacity: 0`，行 `:hover` / `:focus-within` 时显出。主操作常驻。
- 多级菜单 `.dui-menu`：打开延迟 120ms、关闭延迟 220ms；指针从父项斜向移到子菜单时，用「指针上一位置 + 子菜单近侧上下两角」组成三角形，指针在三角形内就不切换（`DataUI.pointInTriangle` / `safeTriangle`）。
- 不在每一行常驻三个图标按钮；不做悬停即跳的菜单。

## 规范六：浏览器实测验收

`render-audit.mjs` 在真实渲染后的 DOM 上判定，不读源码。规则：

| 规则 | 判定 | 级别 |
|---|---|---|
| `noNestedBoxes` | 有边框 / 模糊阴影 / 异色底的块嵌在另一个有框块里；≥ 3 个并列带框大数字卡 | error |
| `grid4px` | padding、上下 margin、gap 不是 4 的倍数（0/1/2px 除外，图表豁免） | error |
| `colorRatio90_10` | 渐变、发光阴影、text-shadow；文字标签 ≥ 3 个色相族；彩色填充 > 10% 页面面积 | error（文字胶囊为 warning） |
| `tabularNumbers` | 数字文本没用 tabular-nums 也不是等宽字体 | error |
| `renderIntegrity` | 页面横向滚动；文本被裁且无省略号；同级文字重叠；表格行高 > 中位数 1.25 倍（折行） | error（省略号无 `title` 为 warning） |
| `textContrast` | 文本对比度 < 4.5:1（≥ 24px 或 ≥ 18.66px 粗体为 3:1） | error |
| `typography` | body 首选字体不是 Geist；H1 下有 > 60 字的说明段；图标不是 24 框 18 字形 | error / warning |
| `textBudget` | `<p>` > 45 字；单元格 > 28 字且未截断；长段文字多于数字 + 图表 + 画面 | error |
| `darkMode` | `prefers-color-scheme: dark` 下页面底仍是亮色 | error |
| `runtime` | console 报错、未捕获异常、任何 http(s) 外部请求 | error |

规则函数都是纯函数（输入渲染快照，输出 findings），从 `scripts/render-audit.mjs` 导出，可单测。门禁通过后仍要看截图：对齐、换行、留白、文案是否自解释。

## 常见改法（把一份 AI 味数据页改干净）

| 看到 | 改成 |
|---|---|
| 6 格带框 KPI 卡 | `.dui-comp-strip` 大数字 + 可点击分布条 |
| 一排彩色筛选胶囊 | `.dui-tabs` 底线 Tab + 弱化计数 |
| 多色批次标签 `11/19–11/25 批` | `.dui-status` 圆点 + 短文字 |
| 「完整脉络说明」长文案列 | 只留异常短句（截断 + `title`），完整内容进 `.dui-drawer` |
| 旧 ID / 新 ID 分两列 | 一列 `routeHTML` |
| 表格外框 + 圆角卡片 | 去掉，只留行底线和吸顶表头 |
| H1 下一大段说明 | 一行等宽 `.dui-meta` |
| 只有亮色 | tokens 已带 `light-dark()`，确认没有写死颜色 |
| 两个原生 `<video controls>` 各放各的 | `.dui-media-ab` 一条播控条同步两路 |
| 每张缩略图下一段说明 | `.dui-thumb` 只留分数 + 涨跌 |

## 文件

- `assets/tokens.css` · `assets/components.css` · `assets/components.js` · `assets/fonts/`（Geist、Geist Mono latin woff2 + OFL）
- `assets/templates/ledger.html` · `assets/templates/compare-arena.html` · `assets/templates/media-ab.html` · `assets/templates/workbench.html`（`media/` 是 4 秒 WebM 示例片）
- `scripts/pack-html.mjs` · `scripts/render-audit.mjs` · `scripts/compare-shots.mjs` · `scripts/peaks.mjs` · `scripts/cdp.mjs`
- [references/openrouter-zenmux-patterns.md](references/openrouter-zenmux-patterns.md)：OpenRouter 实测 token 与页面解剖、ZenMux 采集状态
- [references/component-recipes.md](references/component-recipes.md)：每个组件的 HTML / JS 片段
- `evals/evals.json`：触发与验收用例
