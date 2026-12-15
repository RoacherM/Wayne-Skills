import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import '../skills/data-ui/assets/components.js';
import { findChrome, withBrowser } from '../skills/data-ui/scripts/cdp.mjs';
import { PackError, packHtml } from '../skills/data-ui/scripts/pack-html.mjs';
import { boardHTML, compareShots, parseArgs } from '../skills/data-ui/scripts/compare-shots.mjs';
import { computePeaksFromPcm16, extractPeaks } from '../skills/data-ui/scripts/peaks.mjs';
import {
  colorRatio90_10, contrastRatio, darkMode, grid4px, noNestedBoxes, parseColor, renderIntegrity,
  isLocalRequest, runtime, tabularNumbers, textBudget, textContrast, typography,
} from '../skills/data-ui/scripts/render-audit.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILL = join(REPO_ROOT, 'skills/data-ui');
const UI = globalThis.DataUI;
const tmp = mkdtempSync(join(tmpdir(), 'data-ui-test-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

// Minimal rendered-DOM snapshot builder: nodes get ids in order; parent is an index.
function snap(nodes, extra = {}) {
  return {
    viewport: { w: 1440, h: 900 }, doc: { scrollW: 1440, scrollH: 900 }, pageBg: 'rgb(252, 252, 254)',
    bodyFont: '"Geist", sans-serif', geistLoaded: true, subtitle: null, icons: [], tables: [],
    nodes: nodes.map((n, i) => ({ i, sel: n.sel ?? `n${i}`, rect: { x: 0, y: 0, w: 400, h: 200 }, ...n })),
    ...extra,
  };
}
const card = (extra = {}) => ({ bt: 1, br: 1, bb: 1, bl: 1, borderColor: 'rgb(229, 229, 227)', radius: 10, bg: 'rgb(255, 255, 255)', pt: 16, pr: 16, pb: 16, pl: 16, ...extra });
const rules = (findings) => findings.filter((f) => f.level === 'error').map((f) => f.msg);

describe('components.js pure helpers', () => {
  it('formats compact numbers, prices and durations the OpenRouter way', () => {
    assert.equal(UI.formatNum(77_200_000_000_000), '77.2T');
    assert.equal(UI.formatNum(1_050_000), '1.05M');
    assert.equal(UI.formatNum(131_072), '131K');
    assert.equal(UI.formatNum(822), '822');
    assert.equal(UI.formatNum(null), '—');
    assert.equal(UI.formatPrice(0), '$0');
    assert.equal(UI.formatPrice(0.035), '$0.035');
    assert.equal(UI.formatPrice(8), '$8');
    assert.equal(UI.formatPrice(undefined), '—');
    assert.equal(UI.formatMs(548), '548ms');
    assert.equal(UI.formatMs(1890), '1.89s');
  });

  it('renders deltas as arrows with tone only on text', () => {
    assert.equal(UI.deltaHTML(0.24), '<span class="dui-delta" data-tone="pos">↑24%</span>');
    assert.equal(UI.deltaHTML(-0.11), '<span class="dui-delta" data-tone="neg">↓11%</span>');
    assert.match(UI.deltaHTML(null), /—/);
    assert.match(UI.deltaHTML(-0.18, { better: 'down' }), /data-tone="pos">↓18%/, 'cost going down is good');
    assert.match(UI.deltaHTML(0.04, { better: 'down' }), /data-tone="neg">↑4%/);
  });

  it('clamps meter ratios and escapes labels', () => {
    assert.equal(UI.ratio(50, 200), 0.25);
    assert.equal(UI.ratio(500, 200), 1);
    assert.equal(UI.ratio(5, 0), 0);
    const html = UI.meterHTML(79, 350, { label: '<79>' });
    assert.match(html, /--v:22\.6%/);
    assert.match(html, /&lt;79&gt;/);
  });

  it('builds a lineage route with a dash when there is no destination', () => {
    const html = UI.routeHTML({ id: '01a18c9c-4850', node: 'w1', href: 'https://x/?s=1' }, null);
    assert.match(html, /01a18c9c<\/a><small>w1<\/small>/);
    assert.match(html, /→<\/span><span class="dim">—<\/span>/);
  });

  it('status is a dot + text and unknown tones fall back to idle', () => {
    assert.equal(UI.statusHTML('pos', 'OK'), '<span class="dui-status" data-tone="pos">OK</span>');
    assert.match(UI.statusHTML('rainbow', 'x'), /data-tone="idle"/);
  });

  it('picks the best value per direction, ignores missing values, and clamps rangeHTML', () => {
    assert.equal(UI.bestIndex([8, 5, 2], 'min'), 2);
    assert.equal(UI.bestIndex([62, 96, 118], 'max'), 2);
    assert.equal(UI.bestIndex([null, 3, 3], 'max'), 1);
    assert.equal(UI.bestIndex([null, undefined], 'max'), -1);
    assert.equal(UI.multipleOf(8, 2), '4×');
    assert.equal(UI.multipleOf(2, 2), '');
    assert.equal(UI.multipleOf(0, 100), '');
    assert.match(UI.rangeHTML(100, 100, 100), /--lo:98%;--hi:100%/);
  });

  it('sorts numbers, CJK text and keeps missing values last in both directions', () => {
    const rows = [{ v: 3 }, { v: null }, { v: 10 }, { v: 1 }];
    assert.deepEqual(UI.sortRows(rows, 'v', 'ascending').map((r) => r.v), [1, 3, 10, null]);
    assert.deepEqual(UI.sortRows(rows, 'v', 'descending').map((r) => r.v), [10, 3, 1, null]);
    assert.ok(UI.matchesQuery({ a: 'DeepSeek' }, 'deep', ['a']));
    assert.ok(!UI.matchesQuery({ a: 'DeepSeek' }, 'gpt', ['a']));
  });

  it('safe triangle: point inside / outside / on an edge', () => {
    const a = { x: 0, y: 50 };
    const b = { x: 100, y: 0 };
    const c = { x: 100, y: 100 };
    assert.ok(UI.pointInTriangle({ x: 60, y: 50 }, a, b, c));
    assert.ok(!UI.pointInTriangle({ x: 60, y: 5 }, a, b, c));
    assert.ok(UI.pointInTriangle({ x: 100, y: 50 }, a, b, c));
    const [p, top, bottom] = UI.safeTriangle({ x: 10, y: 40 }, { left: 200, right: 400, top: 0, bottom: 300 });
    assert.deepEqual([p, top, bottom], [{ x: 10, y: 40 }, { x: 200, y: 0 }, { x: 200, y: 300 }]);
    assert.ok(UI.OPEN_DELAY < UI.CLOSE_DELAY);
  });
});

describe('charts and media helpers', () => {
  it('niceTicks gives 3–4 round steps covering the max; logTicks scales beyond 1e7 without clipping', () => {
    assert.deepEqual(UI.niceTicks(122), [50, 100, 150]);
    assert.deepEqual(UI.niceTicks(260e12), [100e12, 200e12, 300e12]);
    assert.deepEqual(UI.niceTicks(0), [0]);
    assert.deepEqual(UI.logTicks(800), [1, 10, 100, 1000]);
    assert.deepEqual(UI.logTicks(77.2e12), [1e11, 1e12, 1e13, 1e14]);
  });

  it('stackedBarSVG stacks series per category with no frame, faint ticks and valid log coordinates', () => {
    const svg = UI.stackedBarSVG({ categories: ['W1', 'W2'], series: [{ name: 'a', values: [10, 30] }, { name: 'b', values: [5, 0] }], height: 120, width: 200 });
    assert.equal((svg.match(/<g class="dui-chart-col"/g) ?? []).length, 2);
    assert.equal((svg.match(/<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" fill=/g) ?? []).length, 3, 'zero-height segment omitted');
    assert.match(svg, /<title>W1\na 10\nb 5\n= 15<\/title>/);
    assert.match(svg, /class="dui-chart-tick"/);
    assert.doesNotMatch(svg, /stroke-dasharray|<rect[^>]*stroke=/, 'no dashed grid, no bar outlines');
    const logTiny = UI.stackedBarSVG({ categories: ['x'], series: [{ name: 'a', values: [900] }], scale: 'log' });
    assert.match(logTiny, />1K</);
    const logHuge = UI.stackedBarSVG({ categories: ['T'], series: [{ name: 'a', values: [77.2e12] }], scale: 'log', height: 200, width: 400 });
    assert.doesNotMatch(logHuge, /y="-/, 'trillion-scale log bar must not overflow above top of SVG');
  });

  it('sparkHTML and barListHTML are self-labelled and mark the lead', () => {
    const spark = UI.sparkHTML([1, 2, 4]);
    assert.match(spark, /data-dui-chart/);
    assert.equal((spark.match(/class="last"/g) ?? []).length, 1);
    assert.match(spark, /title="1 · 2 · 4"/);
    const list = UI.barListHTML([{ label: '检索', value: 14.2, delta: -0.31, better: 'down' }, { label: '配音', value: 7.1 }], { format: (v) => `${v}s` });
    assert.match(list, /--v:100%/);
    assert.match(list, /--v:50%/);
    assert.match(list, /14\.2s/);
    assert.match(list, /data-tone="pos">↓31%/);
  });

  it('timecode is fixed width mm:ss.t; syncTarget corrects only beyond 0.04s drift', () => {
    assert.equal(UI.timecode(3.42), '00:03.4');
    assert.equal(UI.timecode(72), '01:12.0');
    assert.equal(UI.timecode(NaN), '00:00.0');
    assert.equal(UI.syncTarget(1.0, 1.03), null);
    assert.equal(UI.syncTarget(1.0, 1.05), 1.0);
    assert.ok(Math.abs(UI.FRAME - 1 / 30) < 1e-9);
  });

  it('markerPct clamps to the track and shortLabel keeps the status slot to 14 characters', () => {
    assert.equal(UI.markerPct(1, 4), 25);
    assert.equal(UI.markerPct(9, 4), 100);
    assert.equal(UI.markerPct(-1, 4), 0);
    assert.equal(UI.markerPct(1, 0), 0);
    assert.equal(UI.shortLabel('口型不同步'), '口型不同步');
    assert.equal([...UI.shortLabel('这是一个非常非常长的质检问题标签文字')].length, 14);
    assert.ok(UI.shortLabel('这是一个非常非常长的质检问题标签文字').endsWith('…'));
  });

  it('waveform helpers normalize peaks by max-pooling and lay out 3+2px pill bars with accent cutover', () => {
    assert.deepEqual(UI.normalizePeaks([], 4), []);
    assert.deepEqual(UI.normalizePeaks([0.1, 0.9, 0.2, 0.4], 2), [0.9, 0.4]);
    assert.deepEqual(UI.normalizePeaks([2, -1], 2), [1, 0]);
    const bars = UI.waveformBars([0, 1, 0.5, 0.2], 20, 28, 0.5);
    assert.equal(bars.length, 4);
    assert.equal(bars[0].w, 3);
    assert.equal(bars[1].x, 5);
    assert.equal(bars[0].played, true);
    assert.equal(bars[3].played, false);
    assert.ok(bars[1].alpha === 0.92 && bars[3].alpha < 0.5);
  });
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).status === 0;
describe('peaks extraction', () => {
  it('computes normalized [0,1] peaks from PCM16, leaves near-silence flat, and rejects invalid bars', () => {
    const pcm = Buffer.alloc(8);
    pcm.writeInt16LE(16384, 0);
    pcm.writeInt16LE(-32768, 4);
    assert.deepEqual(computePeaksFromPcm16(pcm, 2), [0.5, 1]);
    const quiet = Buffer.alloc(8);
    quiet.writeInt16LE(100, 0);
    assert.deepEqual(computePeaksFromPcm16(quiet, 2), [0.003, 0]);
    assert.throws(() => computePeaksFromPcm16(Buffer.alloc(0), NaN), /invalid --bars/);
  });

  it('rejects missing ffmpeg or bad CLI args with exit code 2', () => {
    assert.throws(() => extractPeaks('x.mp4', { ffmpegBin: 'definitely-no-ffmpeg-bin-xyz' }), (err) => err.code === 'NO_FFMPEG');
    assert.equal(spawnSync(process.execPath, [join(SKILL, 'scripts/peaks.mjs')], { encoding: 'utf8' }).status, 2);
    assert.equal(spawnSync(process.execPath, [join(SKILL, 'scripts/peaks.mjs'), 'x.mp4', '--bars', 'abc'], { encoding: 'utf8' }).status, 2);
  });

  it('extracts zero array for audio-less webm when ffmpeg is installed', { skip: hasFfmpeg ? false : 'ffmpeg not on PATH' }, () => {
    const peaks = extractPeaks(join(SKILL, 'assets/templates/media/v1.webm'), { bars: 12 });
    assert.deepEqual(peaks, Array(12).fill(0));
  });
});

describe('render-audit rules on synthetic snapshots', () => {
  it('colour math: parse, contrast', () => {
    assert.deepEqual(parseColor('rgba(3, 8, 10, 0.08)'), { r: 3, g: 8, b: 10, a: 0.08 });
    assert.equal(parseColor('color(srgb 1 0 0)'), null);
    assert.ok(Math.abs(contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }) - 21) < 0.01);
  });

  it('noNestedBoxes flags a bordered card inside a bordered card, not a flat child', () => {
    const nested = snap([{ s: card() }, { parent: 0, s: card({ bg: 'rgb(247, 247, 245)' }), rect: { x: 0, y: 0, w: 200, h: 80 } }]);
    assert.equal(rules(noNestedBoxes(nested)).length, 1);
    const flat = snap([{ s: card() }, { parent: 0, s: { pt: 8 }, rect: { x: 0, y: 0, w: 200, h: 80 } }]);
    assert.deepEqual(rules(noNestedBoxes(flat)), []);
    const control = snap([{ s: card() }, { parent: 0, flags: { control: true }, s: card(), rect: { x: 0, y: 0, w: 200, h: 32 } }]);
    assert.deepEqual(rules(noNestedBoxes(control)), [], 'inputs inside a box are fine');
  });

  it('noNestedBoxes catches a KPI card grid with large figures', () => {
    const kids = [1, 2, 3].flatMap((k) => [
      { parent: 0, s: { bg: 'rgb(255, 255, 255)', pt: 16, pr: 16, pb: 16, pl: 16 }, rect: { x: k * 100, y: 0, w: 96, h: 80 } },
      { parent: 2 * k - 1, ownText: String(100 + k), s: { fontSize: 22 }, rect: { x: k * 100, y: 0, w: 40, h: 28 } },
    ]);
    const s = snap([{ s: { bg: 'rgb(229, 229, 227)' }, rect: { x: 0, y: 0, w: 400, h: 80 } }, ...kids]);
    assert.ok(rules(noNestedBoxes(s)).some((m) => /3 boxed KPI cards/.test(m)));
  });

  it('grid4px allows 0/1/2 and multiples of 4, flags 5/7/10/14', () => {
    const ok = snap([{ s: { pt: 0, pr: 1, pb: 2, pl: 12, mt: 24, rowGap: 4, colGap: 64 } }]);
    assert.deepEqual(rules(grid4px(ok)), []);
    const bad = snap([{ s: { pt: 5, pl: 7, mb: 18, colGap: 10 } }]);
    assert.equal(rules(grid4px(bad)).length, 4);
    const chart = snap([{ flags: { chart: true } }, { parent: 0, s: { pt: 7 } }]);
    assert.deepEqual(rules(grid4px(chart)), [], 'chart internals are exempt');
  });

  it('colorRatio90_10 flags gradients, glow and >= 3 hue families on text chips', () => {
    assert.equal(rules(colorRatio90_10(snap([{ s: { bgImage: 'linear-gradient(red, blue)' } }]))).length, 1);
    assert.equal(rules(colorRatio90_10(snap([{ s: { shadow: 'rgba(118, 36, 244, 0.6) 0px 0px 24px 0px' } }]))).length, 1);
    assert.deepEqual(rules(colorRatio90_10(snap([{ s: { shadow: 'rgba(3, 8, 10, 0.06) 0px 1px 2px 0px' } }]))), [], 'neutral shadow ok');
    const chip = (bg, k) => ({ ownText: `tag ${k}`, rect: { x: 0, y: k * 30, w: 80, h: 20 }, s: { bg, radius: 5 } });
    const two = snap([chip('rgb(236, 253, 245)', 0), chip('rgb(239, 246, 255)', 1)]);
    assert.deepEqual(rules(colorRatio90_10(two)), []);
    const four = snap([chip('rgb(209, 250, 229)', 0), chip('rgb(219, 234, 254)', 1), chip('rgb(254, 205, 211)', 2), chip('rgb(254, 243, 199)', 3)]);
    assert.ok(rules(colorRatio90_10(four)).some((m) => /hue families/.test(m)));
  });

  it('colorRatio90_10 warns on text pills and errors when chroma covers > 10% of the page', () => {
    const pill = snap([{ ownText: '全部 134', rect: { x: 0, y: 0, w: 80, h: 28 }, s: { radius: 999, bg: 'rgb(20, 20, 19)' } }]);
    assert.ok(colorRatio90_10(pill).some((f) => f.level === 'warn' && /pill/.test(f.msg)));
    const banner = snap([{ rect: { x: 0, y: 0, w: 1440, h: 200 }, s: { bg: 'rgb(118, 36, 244)' } }]);
    assert.ok(rules(colorRatio90_10(banner)).some((m) => /chromatic fill/.test(m)));
  });

  it('tabularNumbers flags proportional figures, accepts tabular or mono', () => {
    const s = snap([
      { ownText: '$0.06', s: { fvn: 'normal' } },
      { ownText: '114 t/s', s: { fvn: 'tabular-nums' } },
      { ownText: '01a18c9c', s: { fontFamily: '"Geist Mono", monospace' } },
      { ownText: 'Claude Opus', s: { fvn: 'normal' } },
    ]);
    assert.deepEqual(rules(tabularNumbers(s)), ['"$0.06" not tabular-nums']);
  });

  it('renderIntegrity: horizontal overflow, clipped text, overlap, wrapped rows', () => {
    assert.ok(rules(renderIntegrity(snap([], { doc: { scrollW: 1600, scrollH: 900 } }))).length);
    const clipped = snap([{ text: 'long text', scroll: { w: 500, cw: 200 }, s: { overflowX: 'hidden' } }]);
    assert.match(rules(renderIntegrity(clipped))[0], /clipped without ellipsis/);
    const ellipsis = snap([{ text: 'long text', scroll: { w: 500, cw: 200 }, s: { overflowX: 'hidden', textOverflow: 'ellipsis' } }]);
    assert.deepEqual(rules(renderIntegrity(ellipsis)), []);
    assert.ok(renderIntegrity(ellipsis).some((f) => f.level === 'warn'), 'ellipsis needs title');
    const overlap = snap([{}, { parent: 0, ownText: 'a', rect: { x: 0, y: 0, w: 100, h: 20 } }, { parent: 0, ownText: 'b', rect: { x: 50, y: 5, w: 100, h: 20 } }]);
    assert.match(rules(renderIntegrity(overlap))[0], /overlaps/);
    const rows = snap([], { tables: [{ sel: 'tbody', rows: [48, 48, 48, 48, 72] }] });
    assert.match(rules(renderIntegrity(rows))[0], /1 table rows taller/);
    assert.deepEqual(rules(renderIntegrity(snap([], { tables: [{ sel: 'tbody', rows: [48, 48, 48, 48] }] }))), []);
  });

  it('textContrast composes alpha text over the effective background', () => {
    const ok = snap([{ ownText: 'Author', s: { color: 'rgb(106, 106, 106)' } }]);
    assert.deepEqual(rules(textContrast(ok)), []);
    const faint = snap([{ ownText: '$0.35/M', s: { color: 'rgb(143, 145, 147)' } }]);
    assert.match(rules(textContrast(faint))[0], /contrast 3\.\d+:1/);
    const darkOk = snap([{ ownText: 'Author', s: { color: 'rgba(252, 252, 254, 0.63)' } }], { pageBg: 'rgb(3, 8, 10)' });
    assert.deepEqual(rules(textContrast(darkOk)), []);
    const bigLow = snap([{ ownText: '134', s: { color: 'rgb(130, 130, 130)', fontSize: 32 } }]);
    assert.deepEqual(rules(textContrast(bigLow)), [], 'large text needs only 3:1');
  });

  it('textBudget: long <p>, long untruncated cells, prose outnumbering figures', () => {
    const para = snap([{ tag: 'p', text: '这是一段解释界面怎么用的说明文字，'.repeat(4), ownText: 'x' }]);
    assert.ok(rules(textBudget(para)).some((m) => /paragraph \d+ chars > 45/.test(m)));
    const cell = snap([{ tag: 'td', text: '已迁至 w8（复刻 1 条）→ 进当前 85 批量池（18 条选题）', ownText: '' }]);
    assert.ok(rules(textBudget(cell)).some((m) => /cell text \d+ chars > 28/.test(m)));
    const cut = snap([{ tag: 'td', text: '已迁至 w8（复刻 1 条）→ 进当前 85 批量池（18 条选题）', s: { textOverflow: 'ellipsis' } }]);
    assert.deepEqual(rules(textBudget(cut)), []);
    const prose = 'The interface groups models by provider and lets you compare them';
    const wordy = snap([{ ownText: prose, text: prose }, { ownText: prose, text: prose }, { ownText: '$8', text: '$8' }]);
    assert.ok(rules(textBudget(wordy)).some((m) => /2 prose blocks vs 1/.test(m)));
    const drawer = snap([{ flags: { overlay: true } }, { parent: 0, tag: 'p', text: prose.repeat(2), ownText: prose.repeat(2) }]);
    assert.deepEqual(rules(textBudget(drawer)), [], 'drawer content is exempt');
    assert.deepEqual(rules(textBudget(snap([{ ownText: prose, text: prose }], { charts: 2 }))), [], 'charts count as figures');
  });

  it('typography, darkMode and runtime', () => {
    assert.match(rules(typography(snap([], { bodyFont: '-apple-system, "PingFang SC"' })))[0], /expected Geist/);
    assert.match(rules(typography(snap([], { subtitle: 'x'.repeat(80) })))[0], /subtitle/);
    assert.ok(typography(snap([], { icons: [{ sel: 'svg', w: 14, frame: 14 }] })).some((f) => f.level === 'warn'));
    assert.equal(darkMode(snap([], { pageBg: 'rgb(250, 250, 250)' })).length, 1);
    assert.deepEqual(darkMode(snap([], { pageBg: 'rgb(3, 8, 10)' })), []);
    assert.equal(runtime(snap([], { errors: ['ReferenceError: x'], requests: ['https://fonts.googleapis.com/css'] })).length, 2);
  });

  it('runtime lets file:// and loopback origins through (any port) but not the open internet', () => {
    for (const u of ['file:///tmp/a.html', 'http://127.0.0.1:18765/api/play?id=1', 'http://localhost:3000/x.mp4', 'data:image/png;base64,AA']) assert.equal(isLocalRequest(u), true, u);
    for (const u of ['https://fonts.googleapis.com/css', 'http://example.com/a.mp4', 'http://127.0.0.1.evil.com/x']) assert.equal(isLocalRequest(u), false, u);
    assert.deepEqual(runtime(snap([], { requests: ['http://127.0.0.1:18765/api/play'] })), []);
  });
});

describe('pack-html', () => {
  const dir = join(tmp, 'pack');
  mkdirSync(join(dir, 'fonts'), { recursive: true });
  writeFileSync(join(dir, 'a.css'), '@font-face{font-family:X;src:url("./fonts/x.woff2") format("woff2")}body{color:red}');
  writeFileSync(join(dir, 'fonts/x.woff2'), Buffer.from([1, 2, 3]));
  writeFileSync(join(dir, 'a.js'), 'window.A = "</script>";');

  it('inlines stylesheets, @import url(), scripts, css fonts and preserves non-src img attributes', () => {
    mkdirSync(join(dir, 'media'), { recursive: true });
    writeFileSync(join(dir, 'base.css'), 'h1{font-weight:600}');
    writeFileSync(join(dir, 'imp.css'), '@import url("./base.css");@import "./a.css";');
    writeFileSync(join(dir, 'media/pic.png'), Buffer.from([137, 80, 78, 71]));
    const out = packHtml('<link rel="stylesheet" href="imp.css"><script src="a.js"></script><img alt="media/pic.png" src="media/pic.png">', dir);
    assert.doesNotMatch(out, /<link|src="a\.js"/);
    assert.match(out, /font-weight:600/);
    assert.match(out, /url\("data:font\/woff2;base64,AQID"\)/);
    assert.match(out, /alt="media\/pic\.png" src="data:image\/png;base64,/);
    assert.match(out, /window\.A = "<\\\/script>";/, 'closing script tags inside code are escaped');
  });

  it('refuses remote references instead of fetching them', () => {
    assert.throws(() => packHtml('<link rel="stylesheet" href="https://fonts.googleapis.com/css2">', dir), PackError);
    assert.throws(() => packHtml('<script src="//cdn.jsdelivr.net/x.js"></script>', dir), PackError);
    assert.throws(() => packHtml('<style>@font-face{src:url(https://x/y.woff2)}</style>', dir), PackError);
    assert.throws(() => packHtml('<video src=""></video>', dir), PackError);
  });

  it('video: inlined by default, kept as a re-based relative path with allow-local-media; posters always inlined', () => {
    mkdirSync(join(dir, 'media'), { recursive: true });
    writeFileSync(join(dir, 'media/a.webm'), Buffer.from([9, 9]));
    writeFileSync(join(dir, 'media/a.jpg'), Buffer.from([7]));
    const html = '<video src="media/a.webm" poster="media/a.jpg"></video>';
    assert.match(packHtml(html, dir), /src="data:video\/webm;base64,CQk=" poster="data:image\/jpeg;base64,Bw=="/);
    const linked = packHtml(html, dir, { mode: 'link', outDir: join(dir, 'out') });
    assert.match(linked, /src="\.\.\/media\/a\.webm" poster="data:image\/jpeg/);
    assert.throws(() => packHtml('<video src="https://x/y.mp4"></video>', dir), PackError);
    const templated = '<script>el.innerHTML = `<link rel="stylesheet" href="https://x.css"><style>.x{background:url(https://y)}</style><video src="media/${k}.webm"></video><img src="${u}">`;</script>';
    assert.equal(packHtml(templated, dir), templated, 'tags inside inline scripts are JS strings, left alone');
  });

  it('CLI writes <name>.packed.html and fails with exit 1 on remote refs', () => {
    writeFileSync(join(dir, 'page.html'), '<link rel="stylesheet" href="a.css"><p>x</p>');
    const ok = spawnSync(process.execPath, [join(SKILL, 'scripts/pack-html.mjs'), join(dir, 'page.html')], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.ok(existsSync(join(dir, 'page.packed.html')));
    writeFileSync(join(dir, 'bad.html'), '<script src="https://cdn.x/y.js"></script>');
    const bad = spawnSync(process.execPath, [join(SKILL, 'scripts/pack-html.mjs'), join(dir, 'bad.html')], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /remote reference not allowed/);
  });
});

describe('compare-shots', () => {
  const items = [
    { label: 'Original', shots: { light: 'data:image/png;base64,AA==', dark: 'data:image/png;base64,BB==' }, audit: { light: { errors: 190, warnings: 16 }, dark: { errors: 96, warnings: 8 } } },
    { label: 'Iter 1', shots: { light: 'data:image/png;base64,CC==' } },
    { label: 'Iter <2>', shots: { light: 'data:image/png;base64,DD==' }, audit: { light: { errors: 0, warnings: 0 }, dark: { errors: 0, warnings: 0 } } },
  ];

  it('interactive board has side/slider/onion views, framing/theme switches, scores, and stores each image once', () => {
    const html = boardHTML(items, { mode: 'interactive' });
    for (const m of ['side', 'slider', 'onion']) assert.match(html, new RegExp(`data-m="${m}"`));
    assert.match(html, /data-s="dark"/);
    assert.match(html, /data-f="full"/);
    assert.doesNotMatch(html, /class="cb-grid"[^>]*data-full/);
    assert.match(boardHTML(items, { mode: 'interactive', full: true }), /class="cb-grid"[^>]*data-full/);
    assert.match(html, /190 errors/);
    assert.match(html, /0 errors/);
    assert.match(html, /Iter &lt;2&gt;/);
    assert.equal(html.split('AA==').length - 1, 1, 'base64 appears once (in SHOTS)');
    assert.match(html, /"dark":"data:image\/png;base64,CC=="/, 'missing dark shot falls back to light');
    assert.match(html, /"audit":\{"light":\{"errors":190,"warnings":16\},"dark":\{"errors":96,"warnings":8\}\}/, 'audit counts stored per scheme for interactive toggle');
  });

  it('capture board is static, themed and embeds the chosen scheme', () => {
    const html = boardHTML(items, { mode: 'capture', scheme: 'dark' });
    assert.match(html, /data-theme="dark"/);
    assert.match(html, /src="data:image\/png;base64,BB=="/);
    assert.doesNotMatch(html, /<script>/);
  });

  it('parses label=path/url, unlabelled query URLs, --full and --pairs json, requires >= 2 items', () => {
    const pairs = join(tmp, 'pairs.json');
    writeFileSync(pairs, JSON.stringify([{ label: 'A', src: 'http://127.0.0.1:18765/#audit' }, { label: 'B', src: { light: 'b.png', dark: 'b-dark.png' } }]));
    const { items: parsed, outDir, full } = parseArgs(['--pairs', pairs, '--full', '--out-dir', tmp]);
    assert.equal(full, true);
    assert.deepEqual(parsed.map((p) => p.label), ['A', 'B']);
    assert.equal(parsed[0].src, 'http://127.0.0.1:18765/#audit');
    assert.equal(parsed[1].src.dark, join(tmp, 'b-dark.png'));
    assert.equal(outDir, tmp);
    assert.equal(parseArgs(['Before=x.html', 'After=y.html']).full, false);
    const qs = parseArgs(['http://127.0.0.1:8080/a?x=1', 'http://127.0.0.1:8080/a?x=2']);
    assert.deepEqual(qs.items.map((p) => p.src), ['http://127.0.0.1:8080/a?x=1', 'http://127.0.0.1:8080/a?x=2']);
    assert.throws(() => parseArgs(['only.html']), /at least 2/);
  });
});

describe('skill contract', () => {
  const md = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');

  it('the bilingual report description distinguishes standalone reports from general web design', () => {
    const fm = md.match(/^---\nname: data-ui\ndescription: (.+)\n---\n/);
    assert.ok(fm, 'frontmatter with name + one-line description');
    assert.match(fm[1], /数据/);
    assert.match(fm[1], /OpenRouter/);
    assert.match(fm[1], /comparisons/);
    assert.match(fm[1], /独立 HTML/);
    assert.match(fm[1], /gemini-frontend-design/);
    assert.doesNotMatch(md, /unslop-ui/);
    assert.ok(md.split('\n').length <= 220);
  });

  it('SKILL.md documents the workbench, A/B audio + waveform + markers, loopback delivery and the H.264 Chrome order', () => {
    for (const word of ['workbench.html', '.dui-workbench', 'ab.load', 'markers', '音轨', 'peaks.mjs', '127.0.0.1', '/api/play', '--allow-local-media', '--full', 'H.264']) assert.ok(md.includes(word), `${word} not documented`);
    assert.ok(md.split('\n').length <= 200, 'SKILL.md must stay within 200 lines');
    const recipes = readFileSync(join(SKILL, 'references/component-recipes.md'), 'utf8');
    for (const word of ['dui-workbench', 'ab.load', 'markers', 'setAudio', 'setPeaks', 'peaks.mjs', 'audioLabels', 'scope']) assert.ok(recipes.includes(word), `recipes: ${word}`);
  });

  it('dui-media-mark is centred with a transform, not a negative margin', () => {
    const css = readFileSync(join(SKILL, 'assets/components.css'), 'utf8');
    assert.match(css, /\.dui-media-mark \{[^}]*translate\(-50%, -50%\)/);
  });

  it('every file SKILL.md points at exists', () => {
    const refs = [...md.matchAll(/`((?:assets|scripts|references|evals)\/[\w./-]+)`|\]\(((?:references)\/[\w.-]+)\)/g)].map((m) => m[1] ?? m[2]);
    assert.ok(refs.length >= 10);
    for (const r of refs.filter((x) => !x.endsWith('/'))) assert.ok(existsSync(join(SKILL, r)), `${r} missing`);
  });

  it('tokens carry the agreed light/dark values', () => {
    const css = readFileSync(join(SKILL, 'assets/tokens.css'), 'utf8');
    for (const v of ['#fcfcfe', '#03080a', '#181818', '#6a6a6a', '#7624f4', '#c8ff00', 'rgba(3, 8, 10, 0.08)', 'rgba(252, 252, 254, 0.08)', 'tabular-nums', '450']) {
      assert.ok(css.includes(v), `tokens.css missing ${v}`);
    }
  });

  it('components.css spacing literals stay on the 4px grid', () => {
    const css = readFileSync(join(SKILL, 'assets/components.css'), 'utf8');
    const decls = [...css.matchAll(/(?:^|[;{\s])(padding|margin|gap|row-gap|column-gap)[\w-]*\s*:\s*([^;}]+)/g)];
    for (const [, prop, value] of decls) {
      for (const n of value.match(/-?\d+(?:\.\d+)?px/g) ?? []) {
        const px = Math.abs(parseFloat(n));
        assert.ok(px <= 2 || px % 4 === 0, `${prop}: ${value.trim()} has ${n}`);
      }
    }
  });

  it('evals.json is a non-empty list of {id, prompt, expected_output}', () => {
    const evals = JSON.parse(readFileSync(join(SKILL, 'evals/evals.json'), 'utf8'));
    assert.ok(evals.length >= 5);
    for (const e of evals) assert.deepEqual(Object.keys(e).sort(), ['expected_output', 'id', 'prompt']);
  });
});

// Headless end-to-end: templates pass, runtime interactions hold, and a self-contained bad page fails.
describe('render-audit and runtime end to end (headless Chrome)', { skip: findChrome() ? false : 'no Chrome / chrome-headless-shell on this machine' }, () => {
  const audit = (files) => spawnSync(process.execPath, [join(SKILL, 'scripts/render-audit.mjs'), ...files, '--out-dir', join(tmp, 'audit'), '--json'], { encoding: 'utf8', timeout: 120000 });

  it('all four templates render with 0 errors in Light, Dark and 1024', () => {
    const run = audit(['ledger', 'compare-arena', 'media-ab', 'workbench'].map((t) => join(SKILL, `assets/templates/${t}.html`)));
    assert.equal(run.status, 0, run.stdout.slice(0, 2000) + run.stderr);
    const reports = JSON.parse(run.stdout);
    assert.deepEqual(reports.map((r) => r.errors), [0, 0, 0, 0]);
    for (const r of reports) assert.deepEqual(r.variants.map((v) => v.name), ['light', 'dark', 'light-1024']);
    assert.ok(existsSync(join(tmp, 'audit/ledger.dark.png')));
  });

  it('packed template opens offline and still passes', () => {
    const out = join(tmp, 'ledger.packed.html');
    const pack = spawnSync(process.execPath, [join(SKILL, 'scripts/pack-html.mjs'), join(SKILL, 'assets/templates/ledger.html'), '-o', out], { encoding: 'utf8' });
    assert.equal(pack.status, 0, pack.stderr);
    assert.doesNotMatch(readFileSync(out, 'utf8'), /<link rel="stylesheet"|<script src=/);
    const run = audit([out]);
    assert.equal(run.status, 0, run.stdout.slice(0, 2000));
    assert.equal(JSON.parse(run.stdout)[0].warnings, 0, 'Geist loads from the inlined font');
  });

  it('media template packs with --allow-local-media (videos stay files, re-based) and still passes', () => {
    const out = join(tmp, 'deliver/media-ab.html');
    mkdirSync(dirname(out), { recursive: true });
    const pack = spawnSync(process.execPath, [join(SKILL, 'scripts/pack-html.mjs'), join(SKILL, 'assets/templates/media-ab.html'), '-o', out, '--allow-local-media'], { encoding: 'utf8' });
    assert.equal(pack.status, 0, pack.stderr);
    const html = readFileSync(out, 'utf8');
    assert.doesNotMatch(html, /data:video\//);
    assert.match(html, /src="[^"]*assets\/templates\/media\/v2\.webm"/);
    const run = audit([out]);
    assert.equal(run.status, 0, run.stdout.slice(0, 2000));
  });

  it('workbench runtime preserves playbackRate, draws waveform, switches audio/peaks, jumps markers and respects button Space', async () => {
    await withBrowser(async (browser) => {
      const page = await browser.page();
      try {
        await page.open(pathToFileURL(join(SKILL, 'assets/templates/workbench.html')).href, { width: 1440, height: 900, scheme: 'light' });
        const res = await page.evaluate(`(() => {
          const ab = DataUI.mediaAB(document.getElementById('ab'));
          const c = document.querySelector('.dui-waveform');
          const sum = () => [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data].filter((_, i) => i % 4 === 3).filter((a) => a > 0).length;
          const pixelsBefore = sum();
          document.querySelector('[data-rate="0.5"]').click();
          document.querySelectorAll('#list tbody tr')[3].click();
          const rateAfterRow = document.querySelector('video[data-side="a"]').playbackRate;
          ab.setAudio('a');
          const pixelsAfterAudioA = sum();
          ab.setPeaks({ peaksA: Array.from({ length: 72 }, () => 1) });
          const pixelsAfterSetPeaks = sum();
          const mark = document.querySelector('.dui-media-mark');
          if (mark) mark.click();
          const drawerOpen = document.querySelector('.dui-drawer').hasAttribute('data-open');
          const themeBtn = document.querySelector('[data-dui-theme]');
          themeBtn.focus();
          const sp = new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true });
          themeBtn.dispatchEvent(sp);
          return { pixelsBefore, rateAfterRow, pixelsAfterAudioA, pixelsAfterSetPeaks, drawerOpen, spaceBlocked: sp.defaultPrevented };
        })()`);
        assert.ok(res.pixelsBefore > 0, 'Canvas 2D waveform should paint non-empty pixels');
        assert.equal(res.rateAfterRow, 0.5, 'playbackRate 0.5x must persist across ab.load()');
        assert.notEqual(res.pixelsAfterSetPeaks, res.pixelsAfterAudioA, 'setPeaks must repaint waveform');
        assert.equal(res.drawerOpen, true);
        assert.equal(res.spaceBlocked, false, 'Space on focused button must not be intercepted');
      } finally {
        await page.close();
      }
    });
  });

  it('initTable scope isolates multi-table filters on one page and compareShots --full captures true full-page height', async () => {
    const multi = join(tmp, 'multi.html');
    writeFileSync(multi, `<!doctype html><html><head><link rel="stylesheet" href="${join(SKILL, 'assets/tokens.css')}"><link rel="stylesheet" href="${join(SKILL, 'assets/components.css')}"></head><body>
      <section id="s1"><button data-dui-filter="a">A</button><button data-dui-filter="b">B</button><span data-dui-count></span><table id="t1"><thead><tr><th>N</th></tr></thead><tbody></tbody></table></section>
      <section id="s2"><button data-dui-filter="all">All</button><button data-dui-filter="b">B</button><span data-dui-count></span><table id="t2"><thead><tr><th>N</th></tr></thead><tbody></tbody></table></section>
      <script src="${join(SKILL, 'assets/components.js')}"></script>
      <script>
        const ui = DataUI.initDataUI();
        ui.table({ scope: '#s1', table: '#t1', rows: [{ id: 1, k: 'a' }, { id: 2, k: 'b' }], idField: 'id', searchFields: ['k'], filters: { a: (r) => r.k === 'a', b: (r) => r.k === 'b' }, rowHTML: (r) => '<tr><td>' + r.id + '</td></tr>' });
        ui.table({ table: '#t2', rows: [{ id: 1, k: 'a' }, { id: 2, k: 'b' }], idField: 'id', searchFields: ['k'], filters: { b: (r) => r.k === 'b' }, rowHTML: (r) => '<tr><td>' + r.id + '</td></tr>' });
      </script></body></html>`);
    await withBrowser(async (browser) => {
      const page = await browser.page();
      try {
        await page.open(pathToFileURL(multi).href, { width: 1024, height: 800, scheme: 'light' });
        const counts = await page.evaluate(`(() => {
          document.querySelector('#s1 [data-dui-filter="b"]').click();
          const afterS1 = [document.querySelector('#s1 [data-dui-count]').textContent, document.querySelector('#s2 [data-dui-count]').textContent];
          document.querySelector('#s1 [data-dui-filter="b"]').click();
          document.querySelector('#s2 [data-dui-filter="all"]').click();
          return { afterS1, s1AfterS2: document.querySelector('#s1 [data-dui-count]').textContent };
        })()`);
        assert.deepEqual(counts.afterS1, ['1', '2']);
        assert.equal(counts.s1AfterS2, '2');
      } finally {
        await page.close();
      }
    });
    const fullDir = join(tmp, 'cmp-full');
    const res = await compareShots([{ label: 'L', src: join(SKILL, 'assets/templates/ledger.html') }, { label: 'W', src: join(SKILL, 'assets/templates/workbench.html') }], fullDir, { full: true });
    assert.notEqual(res.items[0].audit.light.warnings, undefined);
    const board = readFileSync(res.board, 'utf8');
    const firstPng = Buffer.from(board.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/)[1], 'base64');
    assert.ok(firstPng.readUInt32BE(20) > 900, '--full capture height on ledger must exceed 900px viewport');
  });

  it('portable bad-page fixture fails render-audit across nested boxes, 4px grid, hues, typography, darkMode and textBudget', () => {
    const bad = join(tmp, 'bad-ui.html');
    const prose = 'This explanation paragraph explains how the dashboard cards should be read by operators and reviewers.';
    writeFileSync(bad, `<!doctype html><html><body style="background:#fff;font-family:Arial,sans-serif;padding:7px">
      <h1>Bad</h1><p>${prose}</p>
      <div style="border:1px solid #ddd;border-radius:10px;padding:10px">
        <div style="border:1px solid #ccc;border-radius:8px;padding:7px;background:#f5f5f5">
          <span style="background:rgb(209,250,229);padding:4px 8px">A</span>
          <span style="background:rgb(219,234,254);padding:4px 8px">B</span>
          <span style="background:rgb(254,205,211);padding:4px 8px">C</span>
        </div>
      </div></body></html>`);
    const run = audit([bad]);
    assert.equal(run.status, 1);
    const found = new Set(JSON.parse(run.stdout)[0].variants.flatMap((v) => v.findings.filter((f) => f.level === 'error').map((f) => f.rule)));
    for (const rule of ['noNestedBoxes', 'grid4px', 'colorRatio90_10', 'typography', 'darkMode', 'textBudget']) assert.ok(found.has(rule), `${rule} not reported`);
  });
});
