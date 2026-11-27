// data-ui runtime: zero-dependency classic script. Works inline (file://) and under Node (import for side effect).
// Sets globalThis.DataUI. Pure helpers are DOM-free so test/data-ui.test.mjs can call them directly.
// Waveform Canvas 2D bar geometry & alpha curve adapted from elevenlabs/ui (MIT, Copyright (c) 2025 Eleven Labs Inc.).
(function attach(root) {
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESC[ch]);

  // 18px glyphs on a 24 viewBox, 1.5px stroke (styled by .dui-icon svg).
  const ICONS = {
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    external: '<path d="M14 4.5h5.5V10M19.5 4.5 11 13M18 14v4.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1H10"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z"/>',
    more: '<circle cx="5.5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18.5" cy="12" r="1"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    play: '<path d="M8 5.5v13l10.5-6.5Z"/>',
    pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
    muted: '<path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3ZM16 9.5l5 5M21 9.5l-5 5"/>',
  };
  const icon = (name) => `<span class="dui-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS[name]}</svg></span>`;

  const SUFFIX = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  // formatNum(1234567) -> "1.23M"; compact suffixes like OpenRouter's "77.2T tokens".
  function formatNum(value, { digits = 3 } = {}) {
    if (value === null || value === undefined || Number.isNaN(value)) return '—';
    const abs = Math.abs(value);
    for (const [base, unit] of SUFFIX) {
      if (abs >= base) return `${+(value / base).toPrecision(digits)}${unit}`;
    }
    return String(+value.toPrecision(Math.max(digits, String(Math.trunc(abs)).length)));
  }
  // "$/1M" cell value: price per million tokens, no unit (unit lives in <th>).
  function formatPrice(perMillion) {
    if (perMillion === null || perMillion === undefined) return '—';
    if (perMillion === 0) return '$0';
    return `$${perMillion >= 1 ? +perMillion.toFixed(2) : +perMillion.toPrecision(3)}`;
  }
  function formatMs(ms) {
    if (ms === null || ms === undefined) return '—';
    return ms >= 1000 ? `${+(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
  }
  // better: 'up' (default, e.g. score) or 'down' (cost, latency) — decides which direction is green.
  function deltaHTML(ratio, { better = 'up' } = {}) {
    if (ratio === null || ratio === undefined) return '<span class="dim">—</span>';
    const pct = Math.round(ratio * 100);
    if (pct === 0) return '<span class="dui-delta">0%</span>';
    const tone = (pct > 0) === (better === 'up') ? 'pos' : 'neg';
    return `<span class="dui-delta" data-tone="${tone}">${pct > 0 ? '↑' : '↓'}${Math.abs(pct)}%</span>`;
  }
  // Ratio of value against the column max, clamped to [0, 1].
  function ratio(value, max) {
    if (!max || !Number.isFinite(value)) return 0;
    return Math.min(1, Math.max(0, value / max));
  }
  function meterHTML(value, max, { label, color } = {}) {
    const pct = Math.round(ratio(value, max) * 1000) / 10;
    const text = label ?? formatNum(value);
    const tint = color ? `;--c:${color}` : '';
    return `<span class="dui-meter" title="${esc(text)} / ${esc(formatNum(max))}">${esc(text)}<i style="--v:${pct}%${tint}"></i></span>`;
  }
  function routeHTML(from, to) {
    const hop = (end) => {
      if (!end) return '<span class="dim">—</span>';
      const id = esc(end.id.slice(0, 8));
      const link = end.href ? `<a href="${esc(end.href)}" target="_blank" rel="noopener">${id}</a>` : `<span>${id}</span>`;
      return `${link}${end.node ? `<small>${esc(end.node)}</small>` : ''}`;
    };
    return `<span class="dui-route">${hop(from)}<span class="arrow">→</span>${hop(to)}</span>`;
  }
  const TONES = new Set(['pos', 'neg', 'warn', 'info', 'idle']);
  function statusHTML(tone, label) {
    const t = TONES.has(tone) ? tone : 'idle';
    return `<span class="dui-status" data-tone="${t}">${esc(label)}</span>`;
  }
  // P50–P95 range bar on a shared axis [0, axisMax].
  function rangeHTML(lo, hi, axisMax, { unit = '', format = formatNum } = {}) {
    const a = Math.min(98, Math.round(ratio(lo, axisMax) * 100));
    const b = Math.min(100, Math.max(a + 2, Math.round(ratio(hi, axisMax) * 100)));
    return `<span class="dui-range-cell"><span class="dui-range" style="--lo:${a}%;--hi:${b}%"></span>${esc(format(lo))}–${esc(format(hi))}${unit ? `<span class="dui-unit">${esc(unit)}</span>` : ''}</span>`;
  }
  // Index of the best value; direction "max" or "min". Ties: first wins. Missing values never win.
  function bestIndex(values, direction) {
    let best = -1;
    values.forEach((v, i) => {
      if (v === null || v === undefined || Number.isNaN(v)) return;
      if (best < 0 || (direction === 'min' ? v < values[best] : v > values[best])) best = i;
    });
    return best;
  }
  // Relative multiple against the best value, e.g. 2.4 → "2.4×". Best or non-positive values return "".
  function multipleOf(value, best) {
    if (!best || value <= 0 || best <= 0 || !Number.isFinite(value) || !Number.isFinite(best) || value === best) return '';
    const m = Math.max(value, best) / Math.min(value, best);
    return `${+m.toFixed(1)}×`;
  }

  // Safe triangle (Zachary module 4): pointer p, triangle (a, b, c). Barycentric sign test, edges inclusive.
  function pointInTriangle(p, a, b, c) {
    const s = (p1, p2, p3) => (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
    const d1 = s(p, a, b);
    const d2 = s(p, b, c);
    const d3 = s(p, c, a);
    const neg = d1 < 0 || d2 < 0 || d3 < 0;
    const pos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(neg && pos);
  }
  // Triangle from the pointer to the near edge of the submenu rect (left or right side).
  function safeTriangle(pointer, rect) {
    const nearX = pointer.x <= rect.left ? rect.left : rect.right;
    return [pointer, { x: nearX, y: rect.top }, { x: nearX, y: rect.bottom }];
  }
  function sortRows(rows, key, direction) {
    const sign = direction === 'descending' ? -1 : 1;
    return [...rows].sort((r1, r2) => {
      const a = r1[key];
      const b = r2[key];
      const aMissing = a === null || a === undefined || a === '';
      const bMissing = b === null || b === undefined || b === '';
      if (aMissing || bMissing) return Number(aMissing) - Number(bMissing);
      if (typeof a === 'number' && typeof b === 'number') return (a - b) * sign;
      return String(a).localeCompare(String(b), 'zh-CN') * sign;
    });
  }
  function matchesQuery(row, query, fields) {
    if (!query) return true;
    const q = query.trim().toLowerCase();
    return fields.some((f) => String(row[f] ?? '').toLowerCase().includes(q));
  }

  // ---------- charts (pure SVG strings, wrapped in [data-dui-chart]) ----------
  // "Nice" axis ticks: 3–4 round steps covering max.
  function niceTicks(max, count = 4) {
    if (!(max > 0)) return [0];
    const raw = max / count;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw);
    const ticks = [];
    for (let v = step; v < max + step * 0.999 && ticks.length < count; v += step) ticks.push(+v.toPrecision(6));
    return ticks;
  }
  // Log axis: powers of ten covering max.
  function logTicks(max) {
    const ticks = [];
    const cap = Math.max(10, max * 10);
    for (let v = 1; v <= cap && ticks.length < 30; v *= 10) ticks.push(v);
    return ticks.slice(-4);
  }
  const CHART_COLORS = ['var(--dui-c1)', 'var(--dui-c2)', 'var(--dui-c3)', 'var(--dui-c4)', 'var(--dui-c5)', 'var(--dui-c6)'];

  // Stacked vertical bars, OpenRouter /rankings style: no frame, no grid, 3–4 faint ticks, hover readout.
  // series: [{ name, values: number[] , color? }], categories: string[]
  function stackedBarSVG({ series, categories, scale = 'linear', height = 240, width = 960 }) {
    if (!categories?.length) return '';
    const totals = categories.map((_, k) => series.reduce((sum, s) => sum + (s.values[k] ?? 0), 0));
    const max = Math.max(...totals, 1);
    const ticks = scale === 'log' ? logTicks(max) : niceTicks(max);
    const top = ticks[ticks.length - 1] || max;
    const pad = { l: 48, b: 24, t: 8 };
    const plotH = height - pad.b - pad.t;
    const y = scale === 'log' ? (v) => (v <= 0 ? 0 : (Math.log10(Math.max(1, v) + 1) / Math.log10(top + 1)) * plotH) : (v) => (v / top) * plotH;
    const slot = (width - pad.l) / categories.length;
    const barW = Math.max(4, Math.min(32, slot * 0.62));
    const tickSvg = ticks.map((t) => {
      const ty = pad.t + plotH - y(t);
      return `<line x1="${pad.l}" x2="${width}" y1="${ty}" y2="${ty}" class="dui-chart-tick"/><text x="${pad.l - 8}" y="${ty + 4}" text-anchor="end">${esc(formatNum(t))}</text>`;
    }).join('');
    const bars = categories.map((cat, k) => {
      const x = pad.l + slot * k + (slot - barW) / 2;
      let acc = 0;
      const rects = series.map((s, si) => {
        const v = s.values[k] ?? 0;
        const y0 = y(acc);
        acc += v;
        const h = Math.max(0, y(acc) - y0);
        return h ? `<rect x="${x}" y="${pad.t + plotH - y0 - h}" width="${barW}" height="${h}" fill="${s.color ?? CHART_COLORS[si % CHART_COLORS.length]}"/>` : '';
      }).join('');
      const tip = `${cat}\n${series.map((s) => `${s.name} ${formatNum(s.values[k] ?? 0)}`).join('\n')}\n= ${formatNum(totals[k])}`;
      const label = k % (categories.length <= 14 ? 1 : Math.ceil(categories.length / 12)) === 0 ? `<text x="${x + barW / 2}" y="${height - 6}" text-anchor="middle">${esc(cat)}</text>` : '';
      return `<g class="dui-chart-col" data-total="${esc(formatNum(totals[k]))}" data-cat="${esc(cat)}"><title>${esc(tip)}</title><rect class="dui-chart-hit" x="${pad.l + slot * k}" y="${pad.t}" width="${slot}" height="${plotH}"/>${rects}${label}</g>`;
    }).join('');
    return `<svg class="dui-chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(series.map((s) => s.name).join(', '))}">${tickSvg}${bars}</svg>`;
  }
  function legendHTML(series) {
    return `<div class="dui-legend">${series.map((s, si) => `<span style="--c:${s.color ?? CHART_COLORS[si % CHART_COLORS.length]}">${esc(s.name)}</span>`).join('')}</div>`;
  }
  // Mounts a chart with optional Linear/Log switch and a hover readout; el gets [data-dui-chart].
  function stackedBarChart(el, opts) {
    let scale = opts.scale ?? 'linear';
    let lastWidth = 0;
    el.setAttribute('data-dui-chart', '');
    el.classList.add('dui-chart');
    const paint = () => {
      const width = opts.width ?? Math.max(360, Math.round(el.clientWidth || 560));
      lastWidth = el.clientWidth || width;
      const toggle = opts.toggle === false ? '' : `<div class="dui-segmented dui-segmented-sm">${['linear', 'log'].map((s) => `<button data-scale="${s}" aria-pressed="${s === scale}">${s === 'linear' ? 'Linear' : 'Log'}</button>`).join('')}</div>`;
      el.innerHTML = `<div class="dui-chart-bar">${legendHTML(opts.series)}<span class="dui-chart-read" aria-live="polite"></span>${toggle}</div>${stackedBarSVG({ ...opts, scale, height: opts.height ?? 240, width })}`;
    };
    el.addEventListener('click', (e) => {
      const b = e.target.closest?.('[data-scale]');
      if (b) { scale = b.dataset.scale; paint(); }
    });
    el.addEventListener('pointerover', (e) => {
      const g = e.target.closest?.('.dui-chart-col');
      const read = el.querySelector('.dui-chart-read');
      if (read) read.textContent = g ? `${g.dataset.cat} · ${g.dataset.total}` : '';
    });
    el.addEventListener('pointerleave', () => {
      const read = el.querySelector('.dui-chart-read');
      if (read) read.textContent = '';
    });
    paint();
    if (!opts.width && typeof root.ResizeObserver === 'function') {
      new root.ResizeObserver(() => {
        if (el.clientWidth > 0 && Math.abs(el.clientWidth - lastWidth) > 24) paint();
      }).observe(el);
    }
    return { setScale(s) { scale = s; paint(); } };
  }
  // Inline bar sparkline; last bar takes the accent.
  function sparkHTML(values, { width = 40, height = 14, label } = {}) {
    const max = Math.max(...values, 1);
    const w = width / values.length;
    const bars = values.map((v, k) => {
      const h = Math.max(1, (v / max) * height);
      return `<rect x="${k * w + 0.5}" y="${height - h}" width="${Math.max(1, w - 1)}" height="${h}"${k === values.length - 1 ? ' class="last"' : ''}/>`;
    }).join('');
    return `<span class="dui-spark" data-dui-chart title="${esc(label ?? values.map((v) => formatNum(v)).join(' · '))}"><svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${bars}</svg></span>`;
  }
  // Horizontal share ranking: label · bar · value.
  function barListHTML(items, { format = formatNum, max } = {}) {
    const top = max ?? Math.max(...items.map((it) => it.value), 1);
    return `<ol class="dui-bar-list">${items.map((it) => `<li><span class="label" title="${esc(it.label)}">${esc(it.label)}</span><span class="track" data-dui-chart><i style="--v:${Math.round(ratio(it.value, top) * 1000) / 10}%${it.color ? `;--c:${it.color}` : ''}"></i></span><span class="value">${esc(format(it.value))}</span>${it.delta === undefined ? '' : deltaHTML(it.delta, { better: it.better })}</li>`).join('')}</ol>`;
  }

  // ---------- media A/B ----------
  // "00:03.4" — mm:ss.t, fixed width for tabular display.
  function timecode(seconds) {
    const s = Math.max(0, seconds || 0);
    const m = Math.floor(s / 60);
    const rest = s - m * 60;
    return `${String(m).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
  }
  const FRAME = 1 / 30;
  const DRIFT = 0.04;
  // Target time for B so it stays within DRIFT of A; null when no correction is needed.
  function syncTarget(a, b) {
    return Math.abs(a - b) > DRIFT ? a : null;
  }

  // ---------- DOM wiring (browser only) ----------
  const OPEN_DELAY = 120;
  const CLOSE_DELAY = 220;
  const THEME_KEY = 'dui-theme';

  function initTheme(doc) {
    const html = doc.documentElement;
    let saved = null;
    try { saved = root.localStorage?.getItem(THEME_KEY) ?? null; } catch { saved = null; }
    if (saved === 'light' || saved === 'dark') html.dataset.theme = saved;
    doc.querySelectorAll('[data-dui-theme]').forEach((btn) => {
      const paint = () => {
        const dark = (html.dataset.theme ?? (root.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
        btn.innerHTML = icon(dark ? 'sun' : 'moon');
        btn.setAttribute('aria-label', dark ? 'Light' : 'Dark');
      };
      paint();
      btn.addEventListener('click', () => {
        const dark = (html.dataset.theme ?? (root.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
        html.dataset.theme = dark ? 'light' : 'dark';
        try { root.localStorage?.setItem(THEME_KEY, html.dataset.theme); } catch { /* storage blocked on file:// in some browsers */ }
        paint();
      });
    });
  }

  function initCopy(doc) {
    doc.addEventListener('click', (event) => {
      const btn = event.target.closest?.('[data-dui-copy]');
      if (!btn) return;
      event.stopPropagation();
      const write = root.navigator?.clipboard?.writeText?.(btn.dataset.duiCopy);
      if (!write) return;
      write.then(() => {
        btn.dataset.copied = '';
        btn.innerHTML = icon('check');
        setTimeout(() => { delete btn.dataset.copied; btn.innerHTML = icon('copy'); }, 1200);
      }, () => { /* clipboard denied on restricted contexts */ });
    });
  }

  function initDrawer(doc) {
    const drawer = doc.querySelector('.dui-drawer');
    if (!drawer) return { open() {}, close() {} };
    let scrim = doc.querySelector('.dui-scrim');
    if (!scrim) {
      scrim = doc.createElement('div');
      scrim.className = 'dui-scrim';
      doc.body.append(scrim);
    }
    const close = () => {
      delete drawer.dataset.open;
      delete scrim.dataset.open;
      doc.querySelectorAll('tr[data-open]').forEach((tr) => delete tr.dataset.open);
    };
    const open = (title, pairs, row) => {
      close();
      drawer.innerHTML = `<header><h3>${esc(title)}</h3><button class="dui-icon-btn" data-dui-close aria-label="Close">${icon('close')}</button></header>`
        + `<dl>${pairs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
      drawer.dataset.open = '';
      scrim.dataset.open = '';
      if (row) row.dataset.open = '';
      drawer.querySelector('[data-dui-close]').focus();
    };
    drawer.addEventListener('click', (e) => { if (e.target.closest('[data-dui-close]')) close(); });
    scrim.addEventListener('click', close);
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    return { open, close };
  }

  // Ledger: rows + filters (tabs, figures, distribution bar) + search + sort, all driving one render().
  function initTable(doc, spec) {
    const table = doc.querySelector(spec.table);
    if (!table) throw new Error(`initTable: table not found (${spec.table})`);
    const tbody = table.tBodies[0];
    let scope = doc;
    if (spec.scope) {
      scope = typeof spec.scope === 'string' ? doc.querySelector(spec.scope) : spec.scope;
      if (!scope) throw new Error(`initTable: scope not found (${spec.scope})`);
      scope.dataset.duiScoped = '';
    }
    const cols = table.tHead?.rows[0]?.cells.length || 1;
    const state = { filter: 'all', query: '', key: spec.defaultSort?.key ?? null, dir: spec.defaultSort?.dir ?? 'ascending' };
    const filterFn = (row) => (state.filter === 'all' ? true : spec.filters[state.filter](row));

    const render = () => {
      let rows = spec.rows.filter((r) => filterFn(r) && matchesQuery(r, state.query, spec.searchFields));
      if (state.key) rows = sortRows(rows, state.key, state.dir);
      tbody.innerHTML = rows.length
        ? rows.map((r) => spec.rowHTML(r)).join('')
        : `<tr><td class="dui-empty" colspan="${cols}">0</td></tr>`;
      scope.querySelectorAll('[data-dui-filter]').forEach((el) => {
        if (scope === doc && el.closest?.('[data-dui-scoped]')) return;
        const on = el.dataset.duiFilter === state.filter;
        el.setAttribute(el.getAttribute('role') === 'tab' ? 'aria-selected' : 'aria-pressed', String(on));
      });
      scope.querySelectorAll('.dui-dist').forEach((bar) => {
        if (scope === doc && bar.closest?.('[data-dui-scoped]')) return;
        if (state.filter === 'all') delete bar.dataset.active; else bar.dataset.active = '';
      });
      scope.querySelectorAll('[data-dui-count]').forEach((el) => {
        if (scope === doc && el.closest?.('[data-dui-scoped]')) return;
        el.textContent = String(rows.length);
      });
    };

    scope.addEventListener('click', (event) => {
      const f = event.target.closest?.('[data-dui-filter]');
      if (!f || !scope.contains(f)) return;
      if (scope === doc && f.closest?.('[data-dui-scoped]')) return;
      const next = f.dataset.duiFilter;
      if (next !== 'all' && typeof spec.filters?.[next] !== 'function') return;
      state.filter = state.filter === next && next !== 'all' ? 'all' : next;
      render();
    });

    table.addEventListener('click', (event) => {
      const th = event.target.closest?.('th[data-key] button');
      if (th) {
        const cell = th.closest('th[data-key]');
        const key = cell.dataset.key;
        state.dir = state.key === key && state.dir === 'descending' ? 'ascending' : (state.key === key ? 'descending' : (cell.classList.contains('num') ? 'descending' : 'ascending'));
        state.key = key;
        table.querySelectorAll('th[aria-sort]').forEach((c) => c.removeAttribute('aria-sort'));
        cell.setAttribute('aria-sort', state.dir);
        render();
        return;
      }
      const tr = event.target.closest?.('tbody tr[data-id]');
      if (tr && spec.detail && spec.drawer && !event.target.closest('a,button')) {
        const row = spec.rows.find((r) => String(r[spec.idField]) === tr.dataset.id);
        if (!row) return;
        const d = spec.detail(row);
        spec.drawer.open(d.title, d.pairs, tr);
      }
    });

    const input = spec.search ? (scope.querySelector(spec.search) ?? doc.querySelector(spec.search)) : null;
    if (input) {
      input.addEventListener('input', () => { state.query = input.value; render(); });
      doc.addEventListener('keydown', (e) => {
        const ae = doc.activeElement;
        const typing = ae?.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(ae?.tagName ?? '');
        if (e.key === '/' && !typing && input.getClientRects().length) { e.preventDefault(); input.focus(); }
      });
    }
    if (state.key) {
      const k = root.CSS?.escape ? root.CSS.escape(state.key) : String(state.key).replace(/"/g, '\\"');
      table.querySelector(`th[data-key="${k}"]`)?.setAttribute('aria-sort', state.dir);
    }
    render();
    return { render, state };
  }

  function initHighlight(doc) {
    doc.querySelectorAll('[data-dui-highlight]').forEach((input) => {
      const sel = input.dataset.duiHighlight;
      const arena = sel ? doc.querySelector(sel) : null;
      if (!arena) return;
      const sync = () => { if (input.checked) arena.dataset.highlight = ''; else delete arena.dataset.highlight; };
      input.addEventListener('change', sync);
      sync();
    });
  }

  // Desktop menus: 120ms open delay, 220ms close delay, safe triangle toward the open submenu.
  function initSafeMenus(doc) {
    doc.querySelectorAll('.dui-menu').forEach((menu) => {
      const trigger = menu.querySelector(':scope > button');
      if (!trigger) return;
      trigger.addEventListener('click', () => {
        if ('open' in menu.dataset) delete menu.dataset.open; else menu.dataset.open = '';
      });
      doc.addEventListener('click', (e) => { if (!menu.contains(e.target)) delete menu.dataset.open; });
      const items = [...menu.querySelectorAll(':scope > .dui-menu-list > li')];
      let openItem = null;
      let timer = null;
      let last = null;
      const setOpen = (li) => {
        if (openItem && openItem !== li) delete openItem.dataset.open;
        openItem = li;
        if (li?.querySelector('.dui-menu-list')) li.dataset.open = '';
      };
      const inSafeZone = (point) => {
        const sub = openItem?.querySelector(':scope > .dui-menu-list');
        if (!sub || !last) return false;
        const [a, b, c] = safeTriangle(last, sub.getBoundingClientRect());
        return pointInTriangle(point, a, b, c);
      };
      items.forEach((li) => {
        li.addEventListener('pointerenter', (e) => {
          clearTimeout(timer);
          const point = { x: e.clientX, y: e.clientY };
          const delay = openItem && openItem !== li && inSafeZone(point) ? CLOSE_DELAY : OPEN_DELAY;
          timer = setTimeout(() => setOpen(li), delay);
        });
        li.addEventListener('pointermove', (e) => {
          const point = { x: e.clientX, y: e.clientY };
          if (openItem === li) last = point;
          else if (openItem && inSafeZone(point)) { clearTimeout(timer); timer = setTimeout(() => setOpen(li), CLOSE_DELAY); }
        });
      });
      menu.addEventListener('pointerleave', () => {
        clearTimeout(timer);
        timer = setTimeout(() => setOpen(null), CLOSE_DELAY);
      });
    });
  }

  // <div class="dui-media-ab" data-aspect="16:9"><video data-side="a" data-tag="v1" src></video><video data-side="b" data-tag="v2 · 94" src></video></div>
  // Children are optional for video: an empty .dui-media-ab builds two blank panes and waits for ab.load({...}).
  // Modes: 2-Up | Wipe | Hold A. One control bar, no native controls. Audio is one track at a time (B | A | 静音).
  // Scrubbing supports custom hairline rail or Canvas 2D waveform (via peaks / peaksA / peaksB).
  const AB = new WeakMap();
  function markerPct(t, duration) {
    return duration > 0 ? Math.round(Math.min(1, Math.max(0, t / duration)) * 1000) / 10 : 0;
  }
  // Short status label for the single-line slot; long text belongs in the drawer.
  function shortLabel(text, max = 14) {
    const t = String(text ?? '');
    return [...t].length > max ? `${[...t].slice(0, max - 1).join('')}…` : t;
  }
  // Max-pool downsample or resample peaks into target bucket count clamped to [0, 1].
  function normalizePeaks(peaks, count = 96) {
    if (!Array.isArray(peaks) || !peaks.length) return [];
    const n = Math.max(1, Math.trunc(count));
    if (peaks.length === n) return peaks.map((v) => Math.max(0, Math.min(1, Number(v) || 0)));
    const out = [];
    for (let i = 0; i < n; i += 1) {
      const a = Math.floor((i * peaks.length) / n);
      const b = Math.max(a + 1, Math.ceil(((i + 1) * peaks.length) / n));
      let peak = 0;
      for (let j = a; j < b && j < peaks.length; j += 1) {
        const v = Math.max(0, Math.min(1, Number(peaks[j]) || 0));
        if (v > peak) peak = v;
      }
      out.push(peak);
    }
    return out;
  }
  // Pure bar layout helper for Canvas 2D waveform rendering (geometry & alpha adapted from elevenlabs/ui MIT).
  function waveformBars(peaks, width, height, progress = 0, { barWidth = 3, barGap = 2, baseHeight = 3 } = {}) {
    if (!Array.isArray(peaks) || !peaks.length || width <= 0 || height <= 0) return [];
    const step = barWidth + barGap;
    const barCount = Math.max(1, Math.floor(width / step));
    const vals = normalizePeaks(peaks, barCount);
    const centerY = height / 2;
    const prog = Math.max(0, Math.min(1, progress));
    return vals.map((value, i) => {
      const h = Math.max(baseHeight, value * height * 0.84);
      const played = prog > 0 && (i + 0.5) / barCount <= prog;
      return { x: i * step, y: centerY - h / 2, w: barWidth, h, played, alpha: played ? 0.92 : 0.28 + value * 0.72 };
    });
  }
  function paintWaveform(canvas, peaks, progress = 0, colors = {}) {
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return;
    const r = canvas.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return;
    const dpr = root.devicePixelRatio || 1;
    const targetW = Math.round(r.width * dpr);
    const targetH = Math.round(r.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    const baseColor = colors.base || root.getComputedStyle?.(canvas).color || '#737577';
    const accentColor = colors.accent || '#7624f4';
    const bars = waveformBars(peaks, r.width, r.height, progress);
    for (const b of bars) {
      ctx.fillStyle = b.played ? accentColor : baseColor;
      ctx.globalAlpha = b.alpha;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(b.x, b.y, b.w, b.h, 1.5);
      else ctx.rect(b.x, b.y, b.w, b.h);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function initMediaAB(rootEl) {
    if (AB.has(rootEl)) return AB.get(rootEl);
    const doc = rootEl.ownerDocument;
    const make = (side) => {
      const v = doc.createElement('video');
      v.dataset.side = side;
      return v;
    };
    const a = rootEl.querySelector('[data-side="a"]') ?? make('a');
    const b = rootEl.querySelector('[data-side="b"]') ?? make('b');
    const parsePeaksAttr = (el) => (el?.dataset?.peaks ? JSON.parse(el.dataset.peaks) : null);
    let peaksA = parsePeaksAttr(a);
    let peaksB = parsePeaksAttr(b);
    let peaksShared = parsePeaksAttr(rootEl);
    const isVideo = a.tagName === 'VIDEO';
    const stage = doc.createElement('div');
    stage.className = 'dui-media-stage';
    const tags = {};
    [a, b].forEach((m) => {
      m.removeAttribute('controls');
      if (isVideo) { m.muted = true; m.playsInline = true; m.preload = 'auto'; }
      const pane = doc.createElement('div');
      pane.className = 'dui-media-pane';
      pane.dataset.side = m.dataset.side;
      pane.append(m);
      pane.insertAdjacentHTML('beforeend', `<span class="dui-media-tag"${m.dataset.tag ? '' : ' hidden'}>${esc(m.dataset.tag ?? '')}</span>`);
      tags[m.dataset.side] = pane.querySelector('.dui-media-tag');
      stage.append(pane);
    });
    stage.insertAdjacentHTML('beforeend', '<span class="dui-media-divider" aria-hidden="true"></span>');
    const modes = [['2up', '2-Up'], ['wipe', 'Wipe'], ['hold', 'Hold A']];
    const audioB = rootEl.dataset.audioB || 'B';
    const audioA = rootEl.dataset.audioA || 'A';
    const bar = doc.createElement('div');
    bar.className = 'dui-media-bar';
    bar.innerHTML = `<div class="dui-segmented">${modes.map(([k, l]) => `<button data-mode="${k}" aria-pressed="false">${l}</button>`).join('')}</div>`
      + (isVideo ? `<button class="dui-icon-btn" data-act="play" aria-label="Play">${PLAY}</button>`
        + '<button class="dui-btn dui-btn-ghost" data-act="back" aria-label="Previous frame">-1f</button><button class="dui-btn dui-btn-ghost" data-act="fwd" aria-label="Next frame">+1f</button>'
        + '<div class="dui-media-track" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><span class="dui-scrub-rail"><i class="dui-scrub-fill"></i></span><canvas class="dui-waveform" aria-hidden="true"></canvas><span class="dui-scrub-head" aria-hidden="true"></span><span class="dui-scrub-thumb" aria-hidden="true"></span><span class="dui-media-marks"></span></div>'
        + '<span class="dui-media-time">00:00.0 / 00:00.0</span><span class="grow"></span>'
        + '<div class="dui-segmented"><button data-rate="0.5" aria-pressed="false">0.5×</button><button data-rate="1" aria-pressed="true">1×</button></div>'
        + `<div class="dui-segmented" role="radiogroup" aria-label="音轨" title="音轨">${[['b', audioB], ['a', audioA], ['off', '静音']].map(([k, l]) => `<button data-audio="${k}" role="radio" aria-pressed="${k === 'off'}" aria-checked="${k === 'off'}">${k === 'off' ? MUTED : esc(l)}</button>`).join('')}</div>` : '');
    const status = doc.createElement('div');
    status.className = 'dui-media-status';
    status.setAttribute('aria-live', 'polite');
    rootEl.replaceChildren(stage, bar, ...(isVideo ? [status] : []));
    const setMode = (mode) => {
      rootEl.dataset.mode = mode;
      bar.querySelectorAll('[data-mode]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode)));
    };
    setMode(rootEl.dataset.mode || '2up');
    rootEl.style.setProperty('--wipe', '50%');
    let dragging = false;
    const wipeTo = (e) => {
      const r = stage.getBoundingClientRect();
      rootEl.style.setProperty('--wipe', `${Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))}%`);
    };
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (rootEl.dataset.mode === 'wipe') { dragging = true; stage.setPointerCapture?.(e.pointerId); wipeTo(e); }
      if (rootEl.dataset.mode === 'hold') rootEl.dataset.holding = '';
    });
    stage.addEventListener('pointermove', (e) => { if (dragging) wipeTo(e); });
    const release = () => { dragging = false; delete rootEl.dataset.holding; };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);
    stage.addEventListener('lostpointercapture', release);
    bar.addEventListener('click', (e) => {
      const m = e.target.closest('[data-mode]');
      if (m) setMode(m.dataset.mode);
    });
    if (!isVideo) {
      const api = { setMode };
      AB.set(rootEl, api);
      return api;
    }

    const track = bar.querySelector('.dui-media-track');
    const waveformEl = bar.querySelector('.dui-waveform');
    const scrubFill = bar.querySelector('.dui-scrub-fill');
    const marksEl = bar.querySelector('.dui-media-marks');
    const time = bar.querySelector('.dui-media-time');
    const playBtn = bar.querySelector('[data-act="play"]');
    const both = (fn) => [a, b].forEach(fn);
    let markers = [];
    let onMarker = null;
    let audio = 'off';
    let rate = 1;
    let pendingSeek = null;
    const activePeaks = () => (audio === 'a'
      ? (peaksA?.length ? peaksA : peaksB?.length ? peaksB : peaksShared)
      : (peaksB?.length ? peaksB : peaksA?.length ? peaksA : peaksShared));
    const paintMarks = () => {
      const d = a.duration || 0;
      marksEl.innerHTML = markers.map((m, k) => `<button class="dui-media-mark" data-k="${k}" data-tone="${TONES.has(m.tone) ? m.tone : 'warn'}" style="left:${markerPct(m.t, d)}%" title="${esc(`${timecode(m.t)} ${m.label ?? ''}`)}" aria-label="${esc(`${timecode(m.t)} ${m.label ?? ''}`)}"></button>`).join('');
    };
    const paint = () => {
      const d = a.duration || 0;
      const frac = d > 0 ? Math.max(0, Math.min(1, a.currentTime / d)) : 0;
      const pct = Math.round(frac * 1000) / 10;
      time.textContent = `${timecode(a.currentTime)} / ${timecode(d)}`;
      track.style.setProperty('--prog', `${pct}%`);
      track.setAttribute('aria-valuenow', String(Math.round(a.currentTime * 10) / 10));
      track.setAttribute('aria-valuemax', String(Math.round(d * 10) / 10));
      const p = activePeaks();
      if (p?.length) {
        track.dataset.waveform = '';
        const accent = root.getComputedStyle?.(scrubFill).backgroundColor;
        paintWaveform(waveformEl, p, frac, { accent });
      } else {
        delete track.dataset.waveform;
      }
      playBtn.innerHTML = a.paused ? PLAY : PAUSE;
      playBtn.setAttribute('aria-label', a.paused ? 'Play' : 'Pause');
    };
    const setAudioLabels = (labels = {}) => {
      if (labels.b) bar.querySelector('[data-audio="b"]').textContent = labels.b;
      if (labels.a) bar.querySelector('[data-audio="a"]').textContent = labels.a;
    };
    const setAudio = (which) => {
      audio = which;
      a.muted = which !== 'a';
      b.muted = which !== 'b';
      bar.querySelectorAll('[data-audio]').forEach((x) => {
        x.setAttribute('aria-pressed', String(x.dataset.audio === which));
        x.setAttribute('aria-checked', String(x.dataset.audio === which));
      });
      paint();
    };
    const setPeaks = ({ peaks, peaksA: pa, peaksB: pb } = {}) => {
      if (peaks !== undefined) peaksShared = peaks;
      if (pa !== undefined) peaksA = pa;
      if (pb !== undefined) peaksB = pb;
      paint();
    };
    const sync = () => {
      const t = syncTarget(a.currentTime, b.currentTime);
      if (t !== null && b.readyState >= 1) b.currentTime = t;
      paint();
    };
    const toggle = () => {
      if (a.paused) { both((m) => m.play()?.catch(ignoreAutoplayRefusal)); } else both((m) => m.pause());
    };
    const seekTo = (t) => {
      if (!Number.isFinite(t)) return;
      both((m) => m.pause());
      const target = Math.max(0, t);
      if (a.readyState >= 1) {
        pendingSeek = null;
        a.currentTime = target;
        if (b.readyState >= 1) b.currentTime = a.currentTime;
      } else {
        pendingSeek = target;
      }
      paint();
    };
    const step = (dir) => seekTo(a.currentTime + dir * FRAME);
    const jump = (k) => {
      const m = markers[k];
      if (!m) return;
      seekTo(m.t);
      status.innerHTML = `${statusHTML(m.tone ?? 'warn', shortLabel(m.label))}<span class="dui-media-time">${timecode(m.t)}</span>`;
      onMarker?.(m, k);
    };
    a.addEventListener('timeupdate', sync);
    a.addEventListener('seeked', sync);
    a.addEventListener('loadedmetadata', () => {
      a.playbackRate = rate;
      if (pendingSeek !== null) {
        const target = pendingSeek;
        pendingSeek = null;
        a.currentTime = target;
        if (b.readyState >= 1) b.currentTime = target;
      }
      paint();
      paintMarks();
    });
    b.addEventListener('loadedmetadata', () => {
      b.playbackRate = rate;
      if (a.readyState >= 1) b.currentTime = a.currentTime;
    });
    a.addEventListener('play', paint);
    a.addEventListener('pause', paint);
    a.addEventListener('ended', () => both((m) => m.pause()));
    let scrubbing = false;
    const scrubAt = (e) => {
      const r = track.getBoundingClientRect();
      if (!(r.width > 0) || !a.duration) return;
      const frac = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      seekTo(frac * a.duration);
    };
    track.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.dui-media-mark')) return;
      scrubbing = true;
      track.dataset.dragging = '';
      track.setPointerCapture?.(e.pointerId);
      scrubAt(e);
    });
    track.addEventListener('pointermove', (e) => { if (scrubbing) scrubAt(e); });
    const endScrub = () => { scrubbing = false; delete track.dataset.dragging; };
    track.addEventListener('pointerup', endScrub);
    track.addEventListener('pointercancel', endScrub);
    track.addEventListener('lostpointercapture', endScrub);
    const repaintWave = () => { if (activePeaks()?.length) paint(); };
    if (typeof root.ResizeObserver === 'function') {
      new root.ResizeObserver(repaintWave).observe(track);
    }
    if (typeof root.MutationObserver === 'function') {
      new root.MutationObserver(repaintWave).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    root.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', repaintWave);
    bar.addEventListener('click', (e) => {
      const mark = e.target.closest('.dui-media-mark');
      if (mark) { jump(Number(mark.dataset.k)); return; }
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.act === 'play') toggle();
      if (btn.dataset.act === 'back') step(-1);
      if (btn.dataset.act === 'fwd') step(1);
      if (btn.dataset.audio) setAudio(btn.dataset.audio);
      if (btn.dataset.rate) {
        rate = Number(btn.dataset.rate);
        both((m) => { m.playbackRate = rate; });
        btn.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
      }
    });
    doc.addEventListener('keydown', (e) => {
      if (rootEl.closest('[hidden]') || !rootEl.getClientRects().length) return;
      const ae = doc.activeElement;
      if (ae?.isContentEditable || /INPUT|TEXTAREA|SELECT|BUTTON|A|SUMMARY/.test(ae?.tagName ?? '')) return;
      const all = doc.querySelectorAll('.dui-media-ab');
      if (all.length > 1 && !rootEl.contains(ae)) return;
      if (e.key === ' ') { e.preventDefault(); toggle(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    });
    // ab.load({ srcA, srcB, posterA, posterB, labelA, labelB, audioLabels, peaks, peaksA, peaksB, aspect, markers, onMarker }): swap clips in place.
    const load = (clip) => {
      both((m) => m.pause());
      pendingSeek = null;
      const set = (m, src, poster) => {
        if (poster) m.poster = poster; else m.removeAttribute('poster');
        m.src = src ?? '';
        m.load();
        m.playbackRate = rate;
      };
      set(a, clip.srcA, clip.posterA);
      set(b, clip.srcB, clip.posterB);
      [['a', clip.labelA], ['b', clip.labelB]].forEach(([side, label]) => {
        tags[side].textContent = label ?? '';
        tags[side].hidden = !label;
      });
      if (clip.aspect) rootEl.dataset.aspect = clip.aspect;
      if (clip.audioLabels) setAudioLabels(clip.audioLabels);
      peaksShared = clip.peaks ?? null;
      peaksA = clip.peaksA ?? null;
      peaksB = clip.peaksB ?? null;
      markers = [...(clip.markers ?? [])].sort((x, y) => x.t - y.t);
      onMarker = clip.onMarker ?? null;
      status.textContent = '';
      paintMarks();
      setAudio(audio);
      paint();
    };
    setAudio('off');
    paint();
    const api = { setMode, toggle, step, seekTo, setAudio, setAudioLabels, setPeaks, load, jump };
    AB.set(rootEl, api);
    return api;
  }
  // Autoplay can be refused (no user gesture yet); report real codec/network failures instead of swallowing them.
  const ignoreAutoplayRefusal = (err) => {
    if (err?.name && err.name !== 'NotAllowedError' && err.name !== 'AbortError') {
      console.warn('data-ui playback failed:', err.message ?? err);
    }
  };
  const PLAY = icon('play');
  const PAUSE = icon('pause');
  const MUTED = icon('muted');

  // .dui-thumb video: play muted on hover / focus, rewind on leave.
  function initThumbs(doc) {
    doc.querySelectorAll('.dui-thumb').forEach((t) => {
      const v = t.querySelector('video');
      if (!v) return;
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      const on = () => v.play()?.catch(ignoreAutoplayRefusal);
      const off = () => { v.pause(); v.currentTime = 0; };
      t.addEventListener('pointerenter', on);
      t.addEventListener('focusin', on);
      t.addEventListener('pointerleave', off);
      t.addEventListener('focusout', off);
    });
  }

  function initDataUI(doc = root.document) {
    initTheme(doc);
    initCopy(doc);
    initHighlight(doc);
    initSafeMenus(doc);
    initThumbs(doc);
    doc.querySelectorAll('.dui-media-ab').forEach((el) => initMediaAB(el));
    return { drawer: initDrawer(doc), table: (spec) => initTable(doc, spec) };
  }

  root.DataUI = {
    esc, icon, formatNum, formatPrice, formatMs, deltaHTML, ratio, meterHTML, routeHTML, statusHTML, rangeHTML,
    bestIndex, multipleOf, pointInTriangle, safeTriangle, sortRows, matchesQuery,
    niceTicks, logTicks, stackedBarSVG, stackedBarChart, sparkHTML, barListHTML, timecode, syncTarget,
    markerPct, shortLabel, normalizePeaks, waveformBars, paintWaveform, OPEN_DELAY, CLOSE_DELAY, FRAME, DRIFT, initMediaAB, initDataUI,
    mediaAB: (el) => AB.get(el) ?? initMediaAB(el),
  };
})(globalThis);
