#!/usr/bin/env node
// render-audit: render HTML in headless Chrome (Light 1440x900, Dark 1440x900, Light 1024x800), save PNG + JSON,
// and judge the *rendered* DOM against data-ui rules. Pure rule functions are exported for unit tests.
// Usage: node render-audit.mjs <file.html|url>... [--out-dir DIR] [--json] [--no-shots]
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { withBrowser } from './cdp.mjs';

export const VARIANTS = [
  { name: 'light', width: 1440, height: 900, scheme: 'light' },
  { name: 'dark', width: 1440, height: 900, scheme: 'dark' },
  { name: 'light-1024', width: 1024, height: 800, scheme: 'light' },
];

// ---------- colour helpers ----------
export function parseColor(value) {
  if (!value || value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const m = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/);
  if (!m) return null;
  let a = m[4] === undefined ? 1 : parseFloat(m[4]);
  if (m[4]?.endsWith('%')) a /= 100;
  return { r: +m[1], g: +m[2], b: +m[3], a };
}
function over(top, base) {
  const a = top.a + base.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (k) => (top[k] * top.a + base[k] * base.a * (1 - top.a)) / a;
  return { r: mix('r'), g: mix('g'), b: mix('b'), a };
}
export function luminance({ r, g, b }) {
  const ch = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}
export function contrastRatio(fg, bg) {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
// HSL saturation + hue; "chromatic" means a visible hue, not a neutral grey.
export function hueInfo({ r, g, b }) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) {
    if (max === R) h = 60 * (((G - B) / d) % 6);
    else if (max === G) h = 60 * ((B - R) / d + 2);
    else h = 60 * ((R - G) / d + 4);
  }
  return { h: (h + 360) % 360, s, l, chromatic: s > 0.25 && d > 0.08 };
}
const family = (h) => Math.round(h / 30) % 12;

// ---------- snapshot preparation ----------
const DEFAULT_STYLE = {
  pt: 0, pr: 0, pb: 0, pl: 0, mt: 0, mb: 0, rowGap: 0, colGap: 0,
  bt: 0, br: 0, bb: 0, bl: 0, borderColor: 'transparent', radius: 0,
  bg: 'transparent', bgImage: 'none', shadow: 'none', textShadow: 'none', color: 'rgb(0, 0, 0)',
  fontSize: 14, fontWeight: 400, fontFamily: 'sans-serif', fvn: 'normal', overflowX: 'visible', textOverflow: 'clip',
  position: 'static', opacity: 1, display: 'block', lineHeight: 20,
};
const prepared = new WeakMap();
function prep(snapshot) {
  if (prepared.has(snapshot)) return prepared.get(snapshot);
  const nodes = snapshot.nodes.map((n) => ({ ownText: '', flags: {}, scroll: null, ...n, s: { ...DEFAULT_STYLE, ...n.s } }));
  const byId = new Map(nodes.map((n) => [n.i, n]));
  for (const n of nodes) n.parentNode = n.parent === undefined || n.parent === null ? null : byId.get(n.parent) ?? null;
  const ancestors = (n) => { const out = []; for (let p = n.parentNode; p; p = p.parentNode) out.push(p); return out; };
  const page = parseColor(snapshot.pageBg) ?? { r: 255, g: 255, b: 255, a: 1 };
  const effectiveBg = (n) => {
    const chain = [n, ...ancestors(n)];
    let color = { ...page, a: 1 };
    for (let k = chain.length - 1; k >= 0; k -= 1) {
      const c = parseColor(chain[k].s.bg);
      if (c && c.a > 0) color = over(c, color);
    }
    return color;
  };
  const inChart = (n) => n.flags.chart || ancestors(n).some((a) => a.flags.chart);
  const inOverlay = (n) => n.flags.overlay || ancestors(n).some((a) => a.flags.overlay);
  const hidden = (n) => n.s.opacity === 0 || ancestors(n).some((a) => a.s.opacity === 0);
  const ctx = { nodes, byId, ancestors, effectiveBg, inChart, inOverlay, hidden, page };
  prepared.set(snapshot, ctx);
  return ctx;
}
const sideCount = (s) => [s.bt, s.br, s.bb, s.bl].filter((w) => w >= 0.5).length;
const hasBlurShadow = (shadow) => shadow !== 'none' && /(?:^|\s)-?\d+(?:\.\d+)?px\s+-?\d+(?:\.\d+)?px\s+([2-9]|\d{2,})(?:\.\d+)?px/.test(shadow.replace(/rgba?\([^)]*\)/g, ''));
function finding(rule, level, node, msg) {
  return { rule, level, sel: node?.sel ?? 'document', msg };
}
function isBoxed(ctx, n) {
  if (n.flags.control || ctx.inOverlay(n) || n.rect.w < 40 || n.rect.h < 24) return false;
  if (sideCount(n.s) >= 3 && parseColor(n.s.borderColor)?.a !== 0) return true;
  if (hasBlurShadow(n.s.shadow)) return true;
  return isSurface(ctx, n) && n.s.radius >= 4;
}
function isSurface(ctx, n) {
  if (n.flags.control || n.rect.w < 40 || n.rect.h < 24) return false;
  const pad = Math.max(n.s.pt, n.s.pr, n.s.pb, n.s.pl);
  if (pad < 8) return false;
  const own = parseColor(n.s.bg);
  if (!own || own.a < 0.02) return false;
  const parentBg = n.parentNode ? ctx.effectiveBg(n.parentNode) : ctx.page;
  const mine = ctx.effectiveBg(n);
  return Math.abs(luminance(mine) - luminance(parentBg)) > 0.004 || ((hueInfo(mine).chromatic || hueInfo(parentBg).chromatic) && hueInfo(mine).h !== hueInfo(parentBg).h);
}

// ---------- rules ----------
// 1. No box inside a box: a bordered/shadowed/tinted panel nested in another one.
export function noNestedBoxes(snapshot) {
  const ctx = prep(snapshot);
  const out = [];
  for (const n of ctx.nodes) {
    if (ctx.inOverlay(n) || ctx.inChart(n) || !(isBoxed(ctx, n) || isSurface(ctx, n))) continue;
    const outer = ctx.ancestors(n).find((a) => isBoxed(ctx, a));
    if (outer) out.push(finding('noNestedBoxes', 'error', n, `box inside box ${outer.sel}`));
  }
  // KPI card grids: >= 3 sibling boxes each holding a large figure.
  const groups = new Map();
  for (const n of ctx.nodes) {
    if (!n.parentNode || !(isBoxed(ctx, n) || isSurface(ctx, n))) continue;
    const big = ctx.nodes.some((d) => d.s.fontSize >= 20 && /\d/.test(d.ownText) && (d === n || ctx.ancestors(d).includes(n)));
    if (big) groups.set(n.parentNode, [...(groups.get(n.parentNode) ?? []), n]);
  }
  for (const [parent, kids] of groups) {
    if (kids.length >= 3) out.push(finding('noNestedBoxes', 'error', parent, `${kids.length} boxed KPI cards; use an open .dui-comp-strip`));
  }
  return out;
}

// 2. 4px grid for padding / vertical margin / gap. 0, 1, 2px allowed (hairlines, control insets).
export function grid4px(snapshot) {
  const ctx = prep(snapshot);
  const seen = new Set();
  const out = [];
  const keys = ['pt', 'pr', 'pb', 'pl', 'mt', 'mb', 'rowGap', 'colGap'];
  for (const n of ctx.nodes) {
    if (ctx.inChart(n)) continue;
    for (const k of keys) {
      const v = Math.abs(n.s[k]);
      if (v <= 2.01 || Math.abs(v / 4 - Math.round(v / 4)) < 0.02) continue;
      const id = `${n.sel}|${k}|${v}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(finding('grid4px', 'error', n, `${k} ${+v.toFixed(2)}px is off the 4px grid`));
    }
  }
  return out;
}

// 3. 90:10 colour: no gradients or glow, <= 2 hue families on text chips, chromatic fill <= 10% of page area.
export function colorRatio90_10(snapshot) {
  const ctx = prep(snapshot);
  const out = [];
  const families = new Map();
  let chromaArea = 0;
  for (const n of ctx.nodes) {
    if (/gradient\(/.test(n.s.bgImage)) out.push(finding('colorRatio90_10', 'error', n, 'gradient background'));
    if (n.s.textShadow !== 'none') out.push(finding('colorRatio90_10', 'error', n, 'text-shadow glow'));
    if (n.s.shadow !== 'none') {
      const colors = n.s.shadow.match(/rgba?\([^)]*\)/g) ?? [];
      if (colors.some((c) => { const p = parseColor(c); return p && p.a > 0.1 && hueInfo(p).chromatic; })) out.push(finding('colorRatio90_10', 'error', n, 'coloured glow shadow'));
    }
    if (ctx.inChart(n) || ctx.inOverlay(n)) continue;
    const bg = parseColor(n.s.bg);
    const bd = sideCount(n.s) ? parseColor(n.s.borderColor) : null;
    const tint = [bg, bd].find((c) => c && c.a > 0.04 && hueInfo(c).chromatic);
    if (tint && n.ownText.trim() && n.rect.h <= 32 && n.rect.w <= 240 && !n.flags.control) {
      const f = family(hueInfo(tint).h);
      families.set(f, [...(families.get(f) ?? []), n.sel]);
    }
    if (n.ownText.trim() && n.rect.h <= 32 && n.s.radius >= n.rect.h / 2 - 1 && n.s.radius > 0 && ((bg && bg.a > 0.04) || bd)) {
      out.push(finding('colorRatio90_10', 'warn', n, 'text pill; prefer .dui-status dot + plain text'));
    }
    if (bg && bg.a > 0.04 && hueInfo(bg).chromatic && !n.flags.control) chromaArea += n.rect.w * n.rect.h * bg.a;
  }
  if (families.size >= 3) {
    out.push(finding('colorRatio90_10', 'error', null, `${families.size} hue families on text chips (${[...families.values()].map((v) => v[0]).join(', ')}); use one accent + .dui-status dots`));
  }
  const area = snapshot.doc.scrollW * snapshot.doc.scrollH;
  if (area && chromaArea / area > 0.1) out.push(finding('colorRatio90_10', 'error', null, `chromatic fill ${(100 * chromaArea / area).toFixed(1)}% of page > 10%`));
  return out;
}

// 4. Numbers in tabular figures.
const NUMERIC = /^[\s$¥€£+\-−~≈<>↑↓#]*\d[\d\s,.:/%×xX]*(?:[KMBTkmb]|ms|s|t\/s|tok\/s|%|×)?$/;
export function tabularNumbers(snapshot) {
  const ctx = prep(snapshot);
  const out = [];
  for (const n of ctx.nodes) {
    const t = n.ownText.trim();
    if (!t || t.length > 24 || ctx.inChart(n) || !NUMERIC.test(t)) continue;
    if (/tabular-nums/.test(n.s.fvn) || /mono/i.test(n.s.fontFamily)) continue;
    out.push(finding('tabularNumbers', 'error', n, `"${t}" not tabular-nums`));
  }
  return out.slice(0, 30);
}

// 5. Rendered integrity: no page overflow, clipped text, overlaps or wrapped table rows.
export function renderIntegrity(snapshot) {
  const ctx = prep(snapshot);
  const out = [];
  if (snapshot.doc.scrollW > snapshot.viewport.w + 1) out.push(finding('renderIntegrity', 'error', null, `page scrolls horizontally (${snapshot.doc.scrollW}px > ${snapshot.viewport.w}px)`));
  for (const n of ctx.nodes) {
    if (!n.scroll || ctx.hidden(n)) continue;
    const clipsX = /hidden|clip/.test(n.s.overflowX) && n.scroll.w > n.scroll.cw + 1;
    if (!clipsX || !n.text?.trim()) continue;
    if (n.s.textOverflow === 'ellipsis') {
      if (!n.flags.titled) out.push(finding('renderIntegrity', 'warn', n, 'ellipsis without title= full text'));
    } else out.push(finding('renderIntegrity', 'error', n, 'text clipped without ellipsis'));
  }
  const kids = new Map();
  for (const n of ctx.nodes) {
    // Inline boxes that wrap span whole lines and would look like overlaps; only judge laid-out blocks.
    if (!n.parentNode || !n.ownText.trim() || ctx.hidden(n) || n.s.display === 'inline' || /absolute|fixed/.test(n.s.position) || ctx.inOverlay(n)) continue;
    kids.set(n.parentNode, [...(kids.get(n.parentNode) ?? []), n]);
  }
  for (const list of kids.values()) {
    for (let a = 0; a < list.length; a += 1) {
      for (let b = a + 1; b < list.length; b += 1) {
        const [p, q] = [list[a].rect, list[b].rect];
        const ox = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
        const oy = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
        if (ox > 4 && oy > 4) out.push(finding('renderIntegrity', 'error', list[b], `overlaps ${list[a].sel}`));
      }
    }
  }
  // Spill: a laid-out box whose right edge passes its block ancestor's right edge while nothing clips or scrolls.
  for (const n of ctx.nodes) {
    if (!n.parentNode || ctx.hidden(n) || ctx.inOverlay(n) || ctx.inChart(n) || n.s.display === 'inline' || /absolute|fixed/.test(n.s.position)) continue;
    const box = ctx.ancestors(n).find((p) => p.s.display !== 'inline' && p.s.display !== 'contents');
    if (!box || box.tag === 'body' || ctx.ancestors(n).some((p) => /hidden|clip|auto|scroll/.test(p.s.overflowX))) continue;
    const spill = n.rect.x + n.rect.w - (box.rect.x + box.rect.w);
    if (spill > 2) out.push(finding('renderIntegrity', 'error', n, `spills ${spill}px past ${box.sel}`));
  }
  for (const body of snapshot.tables ?? []) {
    if (body.rows.length < 4) continue;
    const sorted = [...body.rows].sort((x, y) => x - y);
    const median = sorted[Math.floor(sorted.length / 2)];
    const tall = body.rows.filter((h) => h > median * 1.25 + 2).length;
    if (tall) out.push(finding('renderIntegrity', 'error', { sel: body.sel }, `${tall} table rows taller than median ${median}px (text wraps); move long text to a drawer`));
  }
  return out;
}

// 6. Text contrast >= 4.5:1 (3:1 for >= 24px or >= 18.66px bold).
export function textContrast(snapshot) {
  const ctx = prep(snapshot);
  const out = [];
  for (const n of ctx.nodes) {
    if (!n.ownText.trim() || ctx.hidden(n) || n.flags.disabled || n.flags.offscreen) continue;
    if ([n, ...ctx.ancestors(n)].some((a) => a.s.bgImage !== 'none' && !/gradient/.test(a.s.bgImage))) continue;
    const fg = parseColor(n.s.color);
    if (!fg) continue;
    const bg = ctx.effectiveBg(n);
    const ratio = contrastRatio(over(fg, bg), bg);
    const large = n.s.fontSize >= 24 || (n.s.fontSize >= 18.66 && n.s.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5)) out.push(finding('textContrast', 'error', n, `contrast ${ratio.toFixed(2)}:1 for "${n.ownText.trim().slice(0, 24)}"`));
  }
  return out.slice(0, 30);
}

// 7. Typography + canvas: Geist first, no explanatory subtitle under h1, real dark mode, 24px icon frames.
export function typography(snapshot) {
  const out = [];
  const first = (snapshot.bodyFont ?? '').split(',')[0].replace(/["']/g, '').trim().toLowerCase();
  if (first !== 'geist') out.push(finding('typography', 'error', null, `body font starts with "${first}", expected Geist`));
  else if (snapshot.geistLoaded === false) out.push(finding('typography', 'warn', null, 'Geist declared but not loaded (inline the font with pack-html)'));
  if (snapshot.subtitle && snapshot.subtitle.length > 60) out.push(finding('typography', 'error', { sel: snapshot.subtitleSel }, `explanatory subtitle under h1 (${snapshot.subtitle.length} chars); keep one mono meta line`));
  for (const icon of snapshot.icons ?? []) {
    if (Math.abs(icon.w - 18) > 0.5 || Math.abs(icon.frame - 24) > 0.5) out.push(finding('typography', 'warn', icon, `icon ${icon.w}px in ${icon.frame}px frame; use 18px in 24px (.dui-icon)`));
  }
  return out;
}
// 8. Text budget: numbers, charts and media lead; words are 2–6 char labels. Drawers/overlays are exempt.
const PROSE_MIN = 24;
const isNumericish = (t) => (t.match(/[\d$¥€%↑↓×]/g) ?? []).length / Math.max(1, t.replace(/\s/g, '').length) >= 0.3;
export function textBudget(snapshot) {
  const ctx = prep(snapshot);
  const out = [];
  let prose = 0;
  let figures = snapshot.charts ?? 0;
  for (const n of ctx.nodes) {
    if (ctx.inOverlay(n) || ctx.hidden(n) || ctx.inChart(n)) continue;
    const own = n.ownText.trim();
    const text = (n.text ?? '').trim();
    if (own && NUMERIC.test(own)) figures += 1;
    if (n.tag === 'p' && text.length > 45) out.push(finding('textBudget', 'error', n, `paragraph ${text.length} chars > 45; cut to a label or move to a drawer`));
    if ((n.tag === 'td' || n.tag === 'th') && text.length > 28 && n.s.textOverflow !== 'ellipsis') {
      out.push(finding('textBudget', 'error', n, `cell text ${text.length} chars > 28 without ellipsis`));
    }
    if (own.length >= PROSE_MIN && !isNumericish(own) && n.s.display !== 'inline') prose += 1;
  }
  if (prose > figures) out.push(finding('textBudget', 'error', null, `${prose} prose blocks vs ${figures} numbers/charts; lead with figures`));
  return out.slice(0, 30);
}
export function darkMode(snapshot) {
  const bg = parseColor(snapshot.pageBg);
  if (bg && luminance(bg) > 0.1) return [finding('darkMode', 'error', null, `prefers-color-scheme: dark still paints ${snapshot.pageBg}`)];
  return [];
}
// file:// and loopback (127.0.0.1 / localhost / [::1], any port) are local: a single-file page or a local
// preview server streaming /api/play. Anything else is the open internet and fails the gate.
export function isLocalRequest(url) {
  if (/^(data|file|about|blob):/i.test(url)) return true;
  try {
    const { protocol, hostname } = new URL(url);
    return /^https?:$/.test(protocol) && (hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]');
  } catch {
    return false;
  }
}
export function runtime(snapshot) {
  return [
    ...(snapshot.errors ?? []).map((e) => finding('runtime', 'error', null, `console/page error: ${String(e).slice(0, 160)}`)),
    ...(snapshot.requests ?? []).filter((u) => !isLocalRequest(u)).map((u) => finding('runtime', 'error', null, `network request ${u}; external hosts are not allowed (pack-html or serve from 127.0.0.1)`)),
  ];
}

export function auditSnapshot(snapshot, { scheme }) {
  return [
    ...runtime(snapshot), ...noNestedBoxes(snapshot), ...grid4px(snapshot), ...colorRatio90_10(snapshot),
    ...tabularNumbers(snapshot), ...renderIntegrity(snapshot), ...textContrast(snapshot), ...typography(snapshot), ...textBudget(snapshot),
    ...(scheme === 'dark' ? darkMode(snapshot) : []),
  ];
}

// ---------- in-page collector (serialised into the page) ----------
function collect() {
  const px = (v) => parseFloat(v) || 0;
  const vw = innerWidth;
  const nodes = [];
  const ids = new Map();
  const selOf = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      let p = e.tagName.toLowerCase();
      if (e.id) { parts.unshift(`${p}#${e.id}`); break; }
      if (e.classList.length) p += `.${[...e.classList].slice(0, 2).join('.')}`;
      parts.unshift(p);
    }
    return parts.join(' > ');
  };
  const walk = document.body.querySelectorAll('*');
  for (const el of [document.body, ...walk]) {
    if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|LINK|META)$/.test(el.tagName)) continue;
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    const ownText = [...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join('').replace(/\s+/g, ' ');
    let parent = null;
    for (let p = el.parentElement; p; p = p.parentElement) if (ids.has(p)) { parent = ids.get(p); break; }
    const i = nodes.length;
    ids.set(el, i);
    const tag = el.tagName.toLowerCase();
    nodes.push({
      i, parent, tag, sel: selOf(el), ownText, text: el.textContent.replace(/\s+/g, " ").slice(0, 400),
      rect: { x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) },
      scroll: { w: el.scrollWidth, cw: el.clientWidth },
      flags: {
        control: /^(button|input|select|textarea|option|kbd)$/.test(tag) || /^(switch|slider)$/.test(el.getAttribute('role') ?? ''),
        overlay: cs.position === 'fixed' || (cs.position === 'absolute' && px(cs.zIndex) >= 10) || el.matches('dialog,[popover],.dui-drawer,.dui-menu-list'),
        chart: el.matches('[data-dui-chart],canvas'),
        titled: Boolean(el.closest('[title]')),
        disabled: el.matches(':disabled'),
        offscreen: r.left >= vw || r.right <= 0,
      },
      s: {
        pt: px(cs.paddingTop), pr: px(cs.paddingRight), pb: px(cs.paddingBottom), pl: px(cs.paddingLeft),
        mt: px(cs.marginTop), mb: px(cs.marginBottom),
        rowGap: cs.rowGap === 'normal' ? 0 : px(cs.rowGap), colGap: cs.columnGap === 'normal' ? 0 : px(cs.columnGap),
        bt: cs.borderTopStyle === 'none' ? 0 : px(cs.borderTopWidth), br: cs.borderRightStyle === 'none' ? 0 : px(cs.borderRightWidth),
        bb: cs.borderBottomStyle === 'none' ? 0 : px(cs.borderBottomWidth), bl: cs.borderLeftStyle === 'none' ? 0 : px(cs.borderLeftWidth),
        borderColor: cs.borderTopStyle !== 'none' ? cs.borderTopColor : cs.borderLeftColor,
        radius: px(cs.borderTopLeftRadius), bg: cs.backgroundColor, bgImage: cs.backgroundImage, shadow: cs.boxShadow, textShadow: cs.textShadow,
        color: cs.color, fontSize: px(cs.fontSize), fontWeight: px(cs.fontWeight), fontFamily: cs.fontFamily, fvn: cs.fontVariantNumeric,
        overflowX: cs.overflowX, textOverflow: cs.textOverflow, position: cs.position, opacity: px(cs.opacity) || (cs.opacity === '0' ? 0 : 1),
        display: cs.display, lineHeight: px(cs.lineHeight),
      },
    });
  }
  const h1 = document.querySelector('h1');
  let sub = h1?.nextElementSibling ?? null;
  if (!sub && h1?.parentElement) sub = h1.parentElement.nextElementSibling;
  const subMono = sub ? /mono/i.test(getComputedStyle(sub).fontFamily) : false;
  const icons = [...document.querySelectorAll('svg')].filter((s) => !s.closest('[data-dui-chart]')).map((s) => {
    const r = s.getBoundingClientRect();
    const f = s.parentElement.getBoundingClientRect();
    return { sel: selOf(s), w: Math.round(r.width * 10) / 10, frame: Math.round(Math.max(f.width, f.height) * 10) / 10 };
  }).filter((x) => x.w > 0 && x.w <= 32);
  const tables = [...document.querySelectorAll('tbody')].map((tb) => ({ sel: selOf(tb), rows: [...tb.rows].map((tr) => Math.round(tr.getBoundingClientRect().height)) }));
  const bodyBg = getComputedStyle(document.body).backgroundColor;
  const htmlBg = getComputedStyle(document.documentElement).backgroundColor;
  const opaque = (c) => c && c !== 'transparent' && !/,\s*0\)$/.test(c);
  return {
    viewport: { w: innerWidth, h: innerHeight },
    doc: { scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight },
    pageBg: opaque(bodyBg) ? bodyBg : (opaque(htmlBg) ? htmlBg : (matchMedia('(prefers-color-scheme: dark)').matches ? 'rgb(18, 18, 18)' : 'rgb(255, 255, 255)')),
    bodyFont: getComputedStyle(document.body).fontFamily,
    geistLoaded: document.fonts.check('14px Geist') && [...document.fonts].some((f) => /geist/i.test(f.family) && f.status === 'loaded'),
    subtitle: sub && sub.tagName === 'P' && !subMono ? sub.textContent.trim().replace(/\s+/g, ' ') : null,
    subtitleSel: sub ? selOf(sub) : null,
    icons, tables, nodes, charts: document.querySelectorAll('[data-dui-chart] svg, canvas, video, img').length,
  };
}

function toUrl(target) {
  return /^(https?|file):/.test(target) ? target : pathToFileURL(resolve(target)).href;
}

export async function auditTarget(browser, target, { outDir, shots }) {
  const url = toUrl(target);
  const base = basename(target, extname(target)).replace(/[^\w.-]+/g, '_') || 'page';
  const variants = [];
  for (const v of VARIANTS) {
    const page = await browser.page();
    try {
      await page.open(url, v);
      const snapshot = await page.evaluate(`(${collect.toString()})()`);
      Object.assign(snapshot, page.diagnostics());
      const findings = auditSnapshot(snapshot, v);
      let png = null;
      if (shots) {
        png = join(outDir, `${base}.${v.name}.png`);
        writeFileSync(png, await page.screenshot({ fullPage: v.name !== 'light-1024' }));
      }
      variants.push({ ...v, png, findings });
    } finally {
      await page.close();
    }
  }
  const all = variants.flatMap((v) => v.findings.map((f) => ({ ...f, variant: v.name })));
  return { target, url, errors: all.filter((f) => f.level === 'error').length, warnings: all.filter((f) => f.level === 'warn').length, variants };
}

function summarize(report) {
  const lines = [`${report.errors ? 'FAIL' : 'PASS'} ${report.target}  errors=${report.errors} warnings=${report.warnings}`];
  const seen = new Set();
  for (const v of report.variants) {
    for (const f of v.findings) {
      const key = `${f.level}|${f.rule}|${f.sel}|${f.msg}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(`  ${f.level === 'error' ? '✗' : '!'} [${f.rule}] ${v.name} ${f.sel}: ${f.msg}`);
    }
  }
  return lines.join('\n');
}

async function main(argv) {
  const args = argv.slice(2);
  const targets = [];
  let outDir = null;
  let json = false;
  let shots = true;
  for (let k = 0; k < args.length; k += 1) {
    if (args[k] === '--out-dir') {
      if (k + 1 >= args.length || args[k + 1].startsWith('-')) { console.error('render-audit: --out-dir requires a path'); return 2; }
      outDir = args[(k += 1)];
    } else if (args[k] === '--json') json = true;
    else if (args[k] === '--no-shots') shots = false;
    else targets.push(args[k]);
  }
  if (!targets.length) {
    console.error('usage: render-audit.mjs <file.html|url>... [--out-dir DIR] [--json] [--no-shots]');
    return 2;
  }
  const reports = await withBrowser(async (browser) => {
    const out = [];
    for (const t of targets) {
      const dir = resolve(outDir ?? (/^https?:/.test(t) ? '.' : dirname(resolve(t))));
      mkdirSync(dir, { recursive: true });
      const report = await auditTarget(browser, t, { outDir: dir, shots });
      const base = basename(t, extname(t)).replace(/[^\w.-]+/g, '_') || 'page';
      writeFileSync(join(dir, `${base}.audit.json`), JSON.stringify(report, null, 2));
      out.push(report);
    }
    return out;
  });
  if (json) console.log(JSON.stringify(reports, null, 2));
  else console.log(reports.map(summarize).join('\n\n'));
  return reports.some((r) => r.errors) ? 1 : 0;
}

if (process.argv[1] && existsSync(resolve(process.argv[1])) && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv).then((code) => { process.exitCode = code; }, (err) => { console.error(err.stack ?? err); process.exitCode = 2; });
}
