---
name: data-ui
description: 仅用于制作或检查独立 HTML 数据报表、OpenRouter 式对比页和媒体 A/B 质检页。通用网页设计与改版优先用 gemini-frontend-design。Standalone HTML reports and media comparisons.
---

# 独立数据报表与媒体对比

独立报表、台账、排行榜、评测对比和本机媒体质检页用这里的工具。只要数据分析或文字对比时直接回答。

网站、落地页、应用内的仪表盘或组件改版不套用报表模板。优先使用当前环境已有的 `gemini-frontend-design`，缺少该技能时遵循用户要求和项目的设计约定。

只要求检查时，直接对原页面运行 `render-audit.mjs`，用 `--out-dir "$(mktemp -d)"` 把截图和结果写到临时目录。报告问题位置、影响和建议。用户要求修改时才改页面，保留原稿供对比。

## 选模板

| 交付物 | 模板 | 重点 |
|---|---|---|
| 台账、对账、清单 | `assets/templates/ledger.html` | 核对行数、缺失值、筛选和排序 |
| 模型对比、排行榜 | `assets/templates/compare-arena.html` | 统一单位、比较方向与时间范围 |
| 视频或图片 A/B | `assets/templates/media-ab.html` | 同步播放，核对左右版本与音轨 |
| 多条视频逐条质检 | `assets/templates/workbench.html` | 用 `.dui-workbench` 切换条目，`ab.load` 绑定媒体和 `markers` |

在工作目录中复制模板并校正资源路径。用真实数据替换示例，保留原词、精度和单位。沿用 `assets/tokens.css`、`assets/components.css`、`assets/components.js`。数字、图表或画面占主要空间，长说明放进详情。不要为了通过检查删掉理解数据所需的信息。

- 改表格、图表、媒体控件或音轨时查[组件示例](references/component-recipes.md)。用 `scripts/peaks.mjs` 和 ffmpeg 提取音频波形。
- 调整报表样式时查[模板规范与验收项](references/report-format.md)。需要了解取值依据时查 [OpenRouter / ZenMux 对照](references/openrouter-zenmux-patterns.md)。

## 打包和验收

从仓库根目录运行下面的命令，按需替换输入和输出路径。

```bash
S="$PWD/skills/data-ui/scripts"
node "$S/pack-html.mjs" page.html -o report.html
node "$S/render-audit.mjs" report.html --out-dir .scratch/audit
node "$S/compare-shots.mjs" 原稿=old.html 新版=report.html --out-dir .scratch/compare
```

默认交付离线单文件 HTML。打包器拒绝远程资源，只改写标签中的媒体路径。单个视频超过 2 MB 时，可用 `--allow-local-media` 保留相对路径并连同媒体目录交付，或按要求使用支持 Range 的本机服务（如 `127.0.0.1` 的 `/api/play`）。明确要求单文件时先解决体积问题，不自行更换交付形式。

用 `scripts/render-audit.mjs` 检查最终文件或本机 URL。运行环境需要 Node.js 22+，H.264 视频优先用 Google Chrome，其次用 chrome-headless-shell，可通过 `DATA_UI_CHROME` 指定。检查 1440×900 明暗两版与 1024×800 浅色版截图，并实测相关交互。新做或修改的模板报表需达到 0 error，逐项核对 warning。退出码 1 表示发现问题，2 表示检查未完成。

修改已有报表时用 `scripts/compare-shots.mjs` 生成前后对比，默认比较首屏，`--full` 比较整页。交付文件路径、验收结果、对比图及未验证项。
