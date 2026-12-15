# 组件片段

所有片段假设页面已引入：

```html
<link rel="stylesheet" href="ASSETS/tokens.css">
<link rel="stylesheet" href="ASSETS/components.css">
<script src="ASSETS/components.js"></script>   <!-- 放在 body 末尾，之后再写页面脚本 -->
```

将 `ASSETS` 替换为从页面到仓库中 `skills/data-ui/assets` 的相对路径。最后用 `pack-html.mjs` 打成单文件。

## 页面骨架

```html
<main class="dui-page">
  <header class="dui-head">
    <div>
      <h1>标题</h1>
      <div class="dui-meta"><span>来源</span><span>rev 2674</span><span>2026-11-27 07:50</span></div>
    </div>
    <div class="dui-head-actions"><button class="dui-icon-btn" data-dui-theme aria-label="Theme"></button></div>
  </header>
  …
</main>
<aside class="dui-drawer" aria-label="Detail"></aside>
```

区块：`<section class="dui-section"><h2>区块标题</h2>…</section>`（区块间 48px，不加框）。

## 指标带 + 分布条（替代 KPI 卡）

```html
<section class="dui-comp-strip">
  <div class="dui-figures">
    <button class="dui-figure" data-dui-filter="all" aria-pressed="true"><b>134</b><span>全部</span></button>
    <button class="dui-figure" data-dui-filter="done" aria-pressed="false"><b>127</b><span class="dui-status" data-tone="pos">已迁</span></button>
  </div>
  <div class="dui-dist">
    <button data-dui-filter="done" title="已迁 127" aria-label="已迁 127" style="--w:127;--c:var(--dui-pos-dot)"></button>
    <button data-dui-filter="skip" title="未迁 7" aria-label="未迁 7" style="--w:7;--c:var(--dui-neg-dot)"></button>
  </div>
</section>
```

`--w` 是该段的数量（flex-grow），`--c` 是段色。大数字最多 6 个；超过就只留最重要的，其余进 Tab 计数。

## 工具栏

```html
<div class="dui-toolbar">
  <div class="dui-tabs" role="tablist">
    <button class="dui-tab" role="tab" data-dui-filter="all">全部 <small>134</small></button>
    <button class="dui-tab" role="tab" data-dui-filter="cat:摄影">摄影 <small>12</small></button>
  </div>
  <span class="dui-select-wrap"><select class="dui-select" aria-label="Sort"><option>最新</option></select></span>
  <div class="dui-segmented"><button aria-pressed="true">List</button><button aria-pressed="false">Table</button></div>
  <label class="dui-search"><span class="dui-icon"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/></svg></span><input id="q" placeholder="搜索" aria-label="Search"><kbd>/</kbd></label>
</div>
```

## 表格

```html
<div class="dui-table-wrap">
  <table class="dui-table" id="t">
    <thead><tr>
      <th data-key="name"><button>Model</button></th>
      <th class="num" data-key="inP"><button>Input $/1M</button></th>
      <th class="num" data-key="tps"><button>Throughput tok/s</button></th>
      <th>Status</th><th></th>
    </tr></thead>
    <tbody></tbody>
  </table>
</div>
<script>
const { esc, icon, formatPrice, meterHTML, statusHTML, routeHTML, initDataUI } = DataUI;
const ui = initDataUI();
ui.table({
  table: '#t', search: '#q', rows: ROWS, idField: 'id', drawer: ui.drawer,
  filters: { done: (r) => r.state === 'done', 'cat:摄影': (r) => r.cat === '摄影' },
  searchFields: ['name', 'id'],
  defaultSort: { key: 'tps', dir: 'descending' },
  rowHTML: (r) => `<tr data-id="${esc(r.id)}">
    <td class="name">${esc(r.name)}</td>
    <td class="num">${formatPrice(r.inP)}</td>
    <td class="num">${meterHTML(r.tps, MAX_TPS, { label: String(r.tps) })}</td>
    <td>${statusHTML(r.ok ? 'pos' : 'neg', r.ok ? 'OK' : 'Down')}</td>
    <td><span class="dui-row-actions"><button class="dui-icon-btn" data-dui-copy="${esc(r.id)}" aria-label="Copy">${icon('copy')}</button></span></td>
  </tr>`,
  detail: (r) => ({ title: r.name, pairs: [['ID', esc(r.id)], ['说明', esc(r.note ?? '—')]] }),
});
</script>
```

- `filters` 的 key 对应页面上任意 `[data-dui-filter]`；`all` 内置。再次点击当前筛选会回到 `all`。
- 数字列 `th`/`td` 都加 `class="num"`；首次点击数字列按降序。
- 长说明列：`<td class="note" title="全文">短句</td>`（最大 320px，省略号），全文放 `detail`。
- 路由格：`routeHTML({ id, node: 'w1', href }, { id, node: 'w3', href })`，没有去向时第二个参数传 `null` 显示 `—`。

## 对比矩阵（/compare）

```html
<div class="dui-arena-bar">
  <label class="dui-switch"><input type="checkbox" data-dui-highlight="#arena" checked> Highlight best</label>
</div>
<div class="dui-arena" id="arena" style="--cols:3">
  <div class="dui-arena-head">
    <div class="dui-arena-card">
      <div class="dui-arena-pick"><span class="dui-mark">A</span>Claude Opus 4.7<span class="dui-row-actions">…</span></div>
      <span class="dui-select-wrap"><select class="dui-select"><option>Google Vertex</option></select></span>
    </div>
    …
  </div>
  <section class="dui-arena-group"><h2>Pricing</h2>
    <div class="dui-arena-row">
      <div class="dui-arena-cell"><span>Input</span><span>$8 <span class="dui-unit">/ M tokens</span></span></div>
      <div class="dui-arena-cell"><span>Input</span><span>$5 <span class="dui-unit">/ M tokens</span></span></div>
      <div class="dui-arena-cell" data-best><span>Input</span><span>$2 <span class="dui-unit">/ M tokens</span></span></div>
    </div>
  </section>
</div>
```

- 胜出格：`bestIndex(values, 'min' | 'max')` 算出下标后加 `data-best`；开关关掉时不高亮。
- 相对倍数：`<span class="dui-x">${multipleOf(v, best)}</span>`（胜出格返回空串）。
- 范围：`rangeHTML(p50, p95, axisMax, { unit: 'ms', format: String })`，同一行三个格用同一个 `axisMax`。
- 每格都重复写键名（OpenRouter 做法），这样任意一列单独看也能读。

## 双列排行

```html
<ol class="dui-rank-list" style="--rows:5">
  <li><span class="n">1.</span><span class="dui-mark">D</span>
    <span class="who"><a href="#" title="DeepSeek V4.1 Flash">DeepSeek V4.1 Flash</a><span>by deepseek</span></span>
    <span class="use"><span>77.2T tokens</span>${deltaHTML(0.24)}</span></li>
</ol>
```

`--rows` = 每列行数（10 条就是 5），按列填充 1–5 | 6–10。

## 菜单（安全三角）

```html
<div class="dui-menu">
  <button class="dui-btn" aria-haspopup="menu">Export</button>
  <ul class="dui-menu-list" role="menu">
    <li><button role="menuitem">CSV <span class="dui-icon">…chevron…</span></button>
      <ul class="dui-menu-list" role="menu"><li><button role="menuitem">All rows</button></li></ul></li>
    <li><button role="menuitem">PNG</button></li>
  </ul>
</div>
```

`initDataUI()` 自动接管：点击触发器开关；悬停父项 120ms 后展开子菜单；指针在「上一位置 → 子菜单近侧两角」三角形里移动时，经过的其他项要等 220ms 才切换。

## 图表

```html
<section class="dui-section"><h2>每日成片</h2><div id="daily"></div></section>
<script>
DataUI.stackedBarChart(document.getElementById('daily'), {
  categories: ['11/14', '11/15', '11/16'], height: 200, scale: 'linear',   // 'log' 也行；toggle:false 去掉切换
  series: [{ name: 'v2', values: [40, 52, 61] }, { name: 'v1', values: [22, 25, 19] }, { name: '失败', values: [5, 3, 4] }],
});
</script>
```

- 第一条序列是强调色，其余按 `--dui-c2…c6`（墨黑、灰、蓝、青、橙）；要指定就给 `color`。
- 内联趋势：`${DataUI.sparkHTML([52, 58, 61, 66, 71])}` 跟在数字后面。
- 横向排行：`DataUI.barListHTML([{ label: '素材检索', value: 14.2, delta: -0.31, better: 'down' }], { format: (v) => v + 's' })`。
- 其他自绘 SVG / canvas 放进 `<div data-dui-chart>…</div>`。容器内豁免网格和配色检查，但不要加外框、网格线和图例框；刻度用 12px `--dui-fg-2`。

## 视频 / 图片 A/B 舞台

```html
<div class="dui-media-ab" data-aspect="16:9" data-audio-a="原片" data-audio-b="新片">  <!-- 竖屏用 9:16 -->
  <video data-side="a" data-tag="v1 · 71" src="media/v1.webm" poster="media/v1.jpg"></video>
  <video data-side="b" data-tag="v2 · 94" src="media/v2.webm" poster="media/v2.jpg"></video>
</div>
```

- `initDataUI()` 自动接管（单独用：`DataUI.initMediaAB(el)`）。不要写 `controls`，会被移除。
- 进度条自动使用无框细线 `ScrubBar`（悬停/拖拽显示 12px 手柄）；传入 `peaks` / `peaksA` / `peaksB` 时自动切换为 Canvas 2D 波形（`barWidth:3, barGap:2, barRadius:1.5`，已播强调色、未播中性色，切换 `B | A` 音轨同步切换对应波形）。
- 音轨名称支持 HTML `data-audio-a` / `data-audio-b` 或 JS `audioLabels: { a, b }`，默认 `B | A | 静音`；`ab.setAudio('a' | 'b' | 'off')` 可编程切换，永远只有一路出声。
- 图片对比把 `<video>` 换成 `<img data-side="a" …>`，只保留模式切换，没有播控条。
- 默认模式 `2-Up`；`data-mode="wipe"` 或 `"hold"` 可指定初始模式。键盘：Space 播放/暂停，←/→ 逐帧（1/30s）。

### 预计算波形峰值 + 就地换片与标点

```bash
node $S/peaks.mjs clip.mp4 --bars 96 -o clip.peaks.json   # 用 ffmpeg 提取 0..1 峰值；无音轨返回全 0，缺 ffmpeg 退出码 2
```

```js
const ab = DataUI.initMediaAB(document.querySelector('.dui-media-ab'));   // 空容器也行，等 load
ab.load({
  srcA: 'media/v1.mp4', srcB: 'media/v2.mp4', posterA: 'media/v1.jpg', posterB: 'media/v2.jpg',
  labelA: 'v1 · 71', labelB: 'v2 · 94', aspect: '16:9',
  audioLabels: { b: '新片', a: '原片' }, peaksA, peaksB,
  markers: [{ t: 1.4, tone: 'neg', label: '口型不同步' }],          // tone: neg / warn / info / pos
  onMarker: (m) => ui.drawer.open(m.label, [['时间', m.t + 's'], ['说明', DataUI.esc(detail)]]),
});
ab.setPeaks({ peaksB: newPeaksB });   // 运行时异步补充音频波形
```

- 标点是进度条上 6px 圆点（`.dui-media-mark`），点击跳到 `t`，状态槽只放 ≤ 14 字短标签（`DataUI.shortLabel`），长段详情放抽屉。
- 同页有多个表格时给 `ui.table({ ..., scope: '#panel' })` 传容器选择器，隔离 `[data-dui-filter]` 与 `[data-dui-count]`。

## 视频质检工作台

```html
<div class="dui-workbench">
  <div class="dui-workbench-list"><table class="dui-table" id="list">…</table></div>
  <div class="dui-workbench-stage"><div class="dui-media-ab" id="ab" data-aspect="16:9"></div></div>
</div>
```

- 完整可跑示例：`assets/templates/workbench.html`。点行 → `ab.load({ …, markers })`，行 `aria-current="true"` 高亮。
- 交付两种：`pack-html.mjs --allow-local-media`（单文件 + media 目录），或本机 `127.0.0.1` 服务（`/api/play` 支持 Range）；后者在 `render-audit` 里放行回环请求。

## 缩略图格

```html
<div class="dui-media-grid">
  <a class="dui-thumb" href="#" title="v2">
    <span class="frame"><video muted loop playsinline preload="metadata" src="media/v2.webm" poster="media/v2.jpg"></video><span class="dui-media-tag">v2</span></span>
    <span class="stat"><b>94</b>${DataUI.deltaHTML(0.32)}</span>
  </a>
</div>
```

竖屏素材给 `.dui-thumb` 加 `data-aspect="9:16"`。缩略图下面只放数字和涨跌，不写说明。
