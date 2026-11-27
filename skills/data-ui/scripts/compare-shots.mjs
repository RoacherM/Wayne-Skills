#!/usr/bin/env node
// compare-shots: Before/After (2) or Original | Iter 1 | Iter 2 (3+) comparison.
// HTML inputs are rendered headless (Light + Dark 1440x900) and audited; PNG inputs are used as-is.
// Writes compare-board.html (Side by side / Slider / Onion skin, Light/Dark, audit scores; self-contained)
// and compare.light.png / compare.dark.png (labelled side-by-side boards with error-count badges).
// Usage: node compare-shots.mjs Original=a.html "Iter 1=b.html" [--pairs pairs.json] [--full] [--out-dir DIR]
//   pairs.json: [{"label":"Original","src":"a.html"}, ...]   (src may also be http:// URL or { "light": "a.png", "dark": "a-dark.png" })
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { withBrowser } from './cdp.mjs';
import { packHtml } from './pack-html.mjs';
import { auditTarget } from './render-audit.mjs';

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '../assets');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const png64 = (buf) => `data:image/png;base64,${buf.toString('base64')}`;
const isUrl = (s) => typeof s === 'string' && /^https?:\/\//i.test(s);

export function parseArgs(argv) {
  const items = [];
  let outDir = '.';
  let full = false;
  for (let k = 0; k < argv.length; k += 1) {
    const a = argv[k];
    if (a === '--out-dir') {
      if (k + 1 >= argv.length || argv[k + 1].startsWith('-')) throw new Error('--out-dir requires a path');
      outDir = argv[(k += 1)];
    } else if (a === '--full') full = true;
    else if (a === '--pairs') {
      if (k + 1 >= argv.length) throw new Error('--pairs requires a JSON file');
      const file = resolve(argv[(k += 1)]);
      for (const it of JSON.parse(readFileSync(file, 'utf8'))) {
        const fix = (p) => (isUrl(p) ? p : resolve(dirname(file), p));
        items.push({ label: it.label, src: typeof it.src === 'string' ? fix(it.src) : { light: fix(it.src.light), dark: it.src.dark && fix(it.src.dark) } });
      }
    } else if (isUrl(a)) {
      items.push({ label: `#${items.length + 1}`, src: a });
    } else {
      const eq = a.indexOf('=');
      const raw = eq > 0 ? a.slice(eq + 1) : a;
      const target = isUrl(raw) ? raw : resolve(raw);
      items.push(eq > 0 ? { label: a.slice(0, eq), src: target } : { label: `#${items.length + 1}`, src: target });
    }
  }
  if (items.length < 2) throw new Error('compare-shots needs at least 2 items (Before/After or Original | Iter 1 | Iter 2)');
  return { items, outDir: resolve(outDir), full };
}

const BOARD_CSS = `
.cb-bar { display: flex; align-items: center; gap: var(--dui-3); margin-bottom: var(--dui-6); }
.cb-bar .grow { flex: 1; }
.cb-grid { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: var(--dui-6); }
.cb-item header { display: flex; align-items: baseline; justify-content: space-between; gap: var(--dui-3); margin-bottom: var(--dui-3); }
.cb-item h2 { font-size: var(--dui-text-lg); font-weight: 600; }
.cb-item img, .cb-stage img { display: block; width: 100%; border-radius: var(--dui-r-lg); outline: 1px solid var(--dui-line); }
.cb-grid:not([data-full]) .cb-item img, .cb-stage:not([data-full]) img { aspect-ratio: 16 / 10; object-fit: cover; object-position: top left; }
.cb-stage { position: relative; max-width: 1232px; user-select: none; }
.cb-stage .top { position: absolute; inset: 0; }
.cb-stage[data-mode="slider"] .top { clip-path: inset(0 calc(100% - var(--pos)) 0 0); }
.cb-stage[data-mode="onion"] .top { opacity: var(--alpha); }
.cb-handle { position: absolute; top: 0; bottom: 0; left: var(--pos); width: 2px; margin-left: -1px; background: var(--dui-accent); pointer-events: none; }
.cb-stage[data-mode="onion"] .cb-handle { display: none; }
.cb-range { width: 240px; accent-color: var(--dui-accent); }
.cb-pane[hidden] { display: none; }
.cb-score { display: inline-flex; gap: var(--dui-3); }
`;

// Pure: build the board HTML. mode "interactive" or "capture" (static side-by-side for PNG export).
export function boardHTML(items, { mode, scheme = 'light', full = false } = {}) {
  const n = items.length;
  const fullAttr = full ? ' data-full' : '';
  const score = (it, s) => {
    const a = it.audit?.[s];
    if (!a) return '<span class="dui-status" data-tone="idle">image</span>';
    return a.errors ? `<span class="dui-status" data-tone="neg">${a.errors} errors</span>` : '<span class="dui-status" data-tone="pos">0 errors</span>';
  };
  const img = (it, s) => it.shots[s] ?? it.shots.light;
  // capture mode embeds the image; interactive mode fills src from SHOTS so each PNG is stored once.
  const card = (it, k, s) => `<figure class="cb-item"><header><h2>${esc(it.label)}</h2><span class="cb-score">${score(it, s)}${it.audit?.[s] ? `<span class="dui-unit">${it.audit[s].warnings} warn</span>` : ''}</span></header><img data-k="${k}" ${mode === 'capture' ? `src="${img(it, s)}"` : ''} alt="${esc(it.label)}"></figure>`;
  const head = `<!doctype html><html lang="en"${mode === 'capture' ? ` data-theme="${scheme}"` : ''}><head><meta charset="utf-8"><title>Compare · ${items.map((i) => esc(i.label)).join(' | ')}</title>
<link rel="stylesheet" href="${join(ASSETS, 'tokens.css')}"><link rel="stylesheet" href="${join(ASSETS, 'components.css')}"><style>${BOARD_CSS}</style></head><body>`;
  if (mode === 'capture') {
    return `${head}<main id="capture" style="display:inline-block;padding:var(--dui-8)"><div class="cb-grid" style="--n:${n};width:${n * 720}px"${fullAttr}>${items.map((it, k) => card(it, k, scheme)).join('')}</div></main></body></html>`;
  }
  const options = (sel) => items.map((it, k) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(it.label)}</option>`).join('');
  return `${head}<main class="dui-page">
<header class="dui-head"><div><h1>${items.map((i) => esc(i.label)).join(' | ')}</h1><div class="dui-meta"><span>${n} renders</span><span>1440×900</span><span>render-audit</span></div></div>
<div class="dui-head-actions"><div class="dui-segmented" id="framing"><button aria-pressed="${!full}" data-f="viewport">Viewport</button><button aria-pressed="${full}" data-f="full">Full</button></div><div class="dui-segmented" id="scheme"><button aria-pressed="true" data-s="light">Light</button><button aria-pressed="false" data-s="dark">Dark</button></div></div></header>
<div class="cb-bar"><div class="dui-tabs" role="tablist" id="modes"><button class="dui-tab" role="tab" aria-selected="true" data-m="side">Side by side</button><button class="dui-tab" role="tab" aria-selected="false" data-m="slider">Slider</button><button class="dui-tab" role="tab" aria-selected="false" data-m="onion">Onion skin</button></div></div>
<section class="cb-pane" data-pane="side"><div class="cb-grid" style="--n:${n}"${fullAttr}>${items.map((it, k) => card(it, k, scheme)).join('')}</div></section>
<section class="cb-pane" data-pane="stage" hidden>
  <div class="cb-bar"><span class="dui-select-wrap"><select class="dui-select" id="a" aria-label="Under">${options(0)}</select></span><span class="dui-unit">→</span><span class="dui-select-wrap"><select class="dui-select" id="b" aria-label="Over">${options(n - 1)}</select></span><span class="grow"></span><input class="cb-range" id="r" type="range" min="0" max="100" value="50" aria-label="Position"></div>
  <div class="cb-stage" id="stage" data-mode="slider" style="--pos:50%;--alpha:0.5"${fullAttr}><img class="under" alt=""><img class="top" alt=""><span class="cb-handle"></span></div>
</section></main>
<script>
const SHOTS = ${JSON.stringify(items.map((it) => ({ light: img(it, 'light'), dark: img(it, 'dark'), audit: it.audit ?? null })))};
let scheme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', mode = 'side', full = ${JSON.stringify(full)};
const $ = (s) => document.querySelector(s);
const stage = $('#stage');
const badge = (a) => {
  if (!a) return '<span class="dui-status" data-tone="idle">image</span>';
  const s = a.errors ? '<span class="dui-status" data-tone="neg">' + a.errors + ' errors</span>' : '<span class="dui-status" data-tone="pos">0 errors</span>';
  return s + '<span class="dui-unit">' + a.warnings + ' warn</span>';
};
function paint() {
  document.documentElement.dataset.theme = scheme;
  document.querySelectorAll('img[data-k]').forEach((im) => { im.src = SHOTS[im.dataset.k][scheme]; });
  document.querySelectorAll('.cb-item').forEach((fig, idx) => { const s = fig.querySelector('.cb-score'); if (s && SHOTS[idx]) s.innerHTML = badge(SHOTS[idx].audit?.[scheme]); });
  stage.querySelector('.under').src = SHOTS[$('#a').value][scheme];
  stage.querySelector('.top').src = SHOTS[$('#b').value][scheme];
  document.querySelectorAll('#scheme button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.s === scheme)));
  document.querySelectorAll('#framing button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.f === 'full') === full)));
  document.querySelectorAll('#modes button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.m === mode)));
  for (const el of [$('.cb-grid'), stage]) { if (full) el.dataset.full = ''; else delete el.dataset.full; }
  $('[data-pane="side"]').hidden = mode !== 'side';
  $('[data-pane="stage"]').hidden = mode === 'side';
  stage.dataset.mode = mode;
}
$('#scheme').onclick = (e) => { const b = e.target.closest('button'); if (b) { scheme = b.dataset.s; paint(); } };
$('#framing').onclick = (e) => { const b = e.target.closest('button'); if (b) { full = b.dataset.f === 'full'; paint(); } };
$('#modes').onclick = (e) => { const b = e.target.closest('button'); if (b) { mode = b.dataset.m; paint(); } };
$('#a').onchange = paint; $('#b').onchange = paint;
$('#r').oninput = (e) => { stage.style.setProperty('--pos', e.target.value + '%'); stage.style.setProperty('--alpha', e.target.value / 100); };
let drag = false;
const move = (e) => { if (!drag || mode !== 'slider') return; const r = stage.getBoundingClientRect(); const v = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)); stage.style.setProperty('--pos', v + '%'); $('#r').value = v; };
stage.addEventListener('pointerdown', (e) => { drag = true; stage.setPointerCapture(e.pointerId); move(e); });
stage.addEventListener('pointermove', move);
stage.addEventListener('pointerup', () => { drag = false; });
paint();
</script></body></html>`;
}

async function shoot(browser, src, scheme, full = false) {
  const page = await browser.page();
  try {
    const url = isUrl(src) ? src : pathToFileURL(src).href;
    await page.open(url, { width: 1440, height: 900, scheme });
    return await page.screenshot({ fullPage: Boolean(full) });
  } finally {
    await page.close();
  }
}

export async function compareShots(items, outDir, { full = false } = {}) {
  mkdirSync(outDir, { recursive: true });
  return withBrowser(async (browser) => {
    const ready = [];
    for (const it of items) {
      if (typeof it.src === 'string' && (isUrl(it.src) || /\.html?(?:[?#].*)?$/i.test(it.src))) {
        const light = await shoot(browser, it.src, 'light', full);
        const dark = await shoot(browser, it.src, 'dark', full);
        const report = await auditTarget(browser, it.src, { outDir, shots: false });
        const per = (name) => { const v = report.variants.find((x) => x.name === name); const f = v?.findings ?? []; return { errors: f.filter((x) => x.level === 'error').length, warnings: f.filter((x) => x.level === 'warn').length }; };
        ready.push({ label: it.label, shots: { light: png64(light), dark: png64(dark) }, audit: { light: per('light'), dark: per('dark') } });
      } else {
        const src = typeof it.src === 'string' ? { light: it.src } : it.src;
        if (extname(src.light).toLowerCase() !== '.png') throw new Error(`unsupported input ${src.light}; use .html, url or .png`);
        ready.push({ label: it.label, shots: { light: png64(readFileSync(src.light)), ...(src.dark ? { dark: png64(readFileSync(src.dark)) } : {}) } });
      }
    }
    const board = join(outDir, 'compare-board.html');
    writeFileSync(board, packHtml(boardHTML(ready, { mode: 'interactive', full }), outDir));
    const pngs = [];
    for (const scheme of ['light', 'dark']) {
      const tmp = join(outDir, `.compare-capture.${scheme}.html`);
      writeFileSync(tmp, packHtml(boardHTML(ready, { mode: 'capture', scheme, full }), outDir));
      const page = await browser.page();
      try {
        await page.open(pathToFileURL(tmp).href, { width: ready.length * 720 + 64, height: 900, scheme, dpr: 2 });
        const out = join(outDir, `compare.${scheme}.png`);
        writeFileSync(out, await page.screenshot({ selector: '#capture' }));
        pngs.push(out);
      } finally {
        await page.close();
        rmSync(tmp, { force: true });
      }
    }
    return { board, pngs, items: ready.map(({ label, audit }) => ({ label, audit: audit ?? null })) };
  });
}

if (process.argv[1] && existsSync(resolve(process.argv[1])) && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const { items, outDir, full } = parseArgs(process.argv.slice(2));
    compareShots(items, outDir, { full }).then((r) => {
      console.log(`board ${r.board}\n${r.pngs.map((p) => `png   ${p}`).join('\n')}`);
      for (const it of r.items) console.log(`  ${it.label}: ${it.audit ? `light ${it.audit.light.errors} / dark ${it.audit.dark.errors} errors` : 'image'}`);
    }, (err) => { console.error(err.stack ?? err); process.exitCode = 2; });
  } catch (err) {
    console.error(`compare-shots: ${err.message}`);
    process.exitCode = 2;
  }
}
