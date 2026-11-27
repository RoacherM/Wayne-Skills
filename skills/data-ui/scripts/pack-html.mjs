#!/usr/bin/env node
// pack-html: inline local <link rel=stylesheet>, <script src>, <img src> and CSS url() (fonts) into one
// self-contained .html that opens from file:// with zero network. Remote URLs are refused, not fetched.
// <video>/<source> files are inlined by default (refused above 2 MB); --allow-local-media keeps them as
// relative paths re-based to the output file, so large clips stay next to the page instead of bloating it.
// Usage: node pack-html.mjs <page.html> [-o out.html] [--allow-local-media]
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MEDIA_INLINE_MAX = 2 * 1024 * 1024;
const MIME = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif' };
const REMOTE = /^(?:https?:)?\/\//i;

export class PackError extends Error {}

function local(ref, baseDir) {
  if (REMOTE.test(ref)) throw new PackError(`remote reference not allowed: ${ref}`);
  return resolve(baseDir, decodeURIComponent(ref.split(/[?#]/)[0]));
}
function dataUri(file) {
  const mime = MIME[extname(file).toLowerCase()];
  if (!mime) throw new PackError(`unsupported asset type: ${file}`);
  return `data:${mime};base64,${readFileSync(file).toString('base64')}`;
}
function inlineCss(css, cssDir) {
  return css.replace(/@import\s+(?:url\()?\s*['"]?([^'")\s;]+)['"]?\s*\)?\s*;/g, (_all, ref) => {
    const file = local(ref, cssDir);
    return inlineCss(readFileSync(file, 'utf8'), dirname(file));
  }).replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (all, _q, ref) => {
    if (/^(data:|#)/.test(ref)) return all;
    return `url("${dataUri(local(ref, cssDir))}")`;
  });
}
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'))?.[2] ?? null;

// media: { mode: 'inline' } or { mode: 'link', outDir } (keep local video files, paths relative to outDir).
function rewriteMedia(tag, baseDir, media) {
  return tag.replace(/(\s(?:src|poster)\s*=\s*)(["'])(.*?)\2/gi, (all, pre, q, ref) => {
    if (!ref) throw new PackError('empty media src/poster reference');
    if (ref.startsWith('data:') || ref.startsWith('#')) return all;
    const file = local(ref, baseDir);
    const isPoster = /^\s*poster/i.test(pre);
    if (isPoster || media.mode === 'inline') {
      if (!isPoster && statSync(file).size > MEDIA_INLINE_MAX) throw new PackError(`${ref} is over 2 MB; use --allow-local-media to keep it as a file`);
      return `${pre}${q}${dataUri(file)}${q}`;
    }
    return `${pre}${q}${relative(media.outDir, file).split(sep).join('/')}${q}`;
  });
}

// Pure: HTML string + directory it lives in -> packed HTML string.
export function packHtml(html, baseDir, media = { mode: 'inline' }) {
  // Rewrite markup parts only; keep <script> body strings untouched so JS templates aren't mangled.
  return html.split(/(<script\b[^>]*>[\s\S]*?<\/script>)/i).map((part, k) => {
    if (k % 2 === 1) {
      const m = part.match(/^<script\b([^>]*)\bsrc\s*=\s*(["'])(.*?)\2([^>]*)>\s*<\/script>$/i);
      if (!m) return part;
      const code = readFileSync(local(m[3], baseDir), 'utf8').replace(/<\/script/gi, '<\\/script');
      return `<script${m[1]}${m[4]}>\n${code}\n</script>`;
    }
    return part.replace(/<link\b[^>]*>/gi, (tag) => {
      const href = attr(tag, 'href');
      if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) {
        if (href && REMOTE.test(href) && /rel\s*=\s*["']?(preconnect|preload|icon|modulepreload)/i.test(tag)) throw new PackError(`remote reference not allowed: ${href}`);
        return tag;
      }
      if (!href) throw new PackError('stylesheet link missing href');
      const file = local(href, baseDir);
      return `<style>\n${inlineCss(readFileSync(file, 'utf8'), dirname(file))}\n</style>`;
    }).replace(/<img\b[^>]*>/gi, (tag) => tag.replace(/(\bsrc\s*=\s*)(["'])(.*?)\2/i, (all, pre, q, ref) => {
      if (!ref || ref.startsWith('data:')) return all;
      return `${pre}${q}${dataUri(local(ref, baseDir))}${q}`;
    })).replace(/<(?:video|source)\b[^>]*>/gi, (tag) => rewriteMedia(tag, baseDir, media))
      .replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_all, a, css) => `<style${a}>${inlineCss(css, baseDir)}</style>`);
  }).join('');
}

export function packFile(input, output, { allowLocalMedia = false } = {}) {
  const src = resolve(input);
  const media = allowLocalMedia ? { mode: 'link', outDir: dirname(resolve(output)) } : { mode: 'inline' };
  const html = packHtml(readFileSync(src, 'utf8'), dirname(src), media);
  writeFileSync(output, html);
  return { output, bytes: Buffer.byteLength(html) };
}

function main(argv) {
  const args = argv.slice(2);
  const input = args.find((a, k) => !a.startsWith('-') && args[k - 1] !== '-o');
  const oIdx = args.indexOf('-o');
  if (oIdx >= 0 && (!args[oIdx + 1] || args[oIdx + 1].startsWith('-'))) {
    console.error('pack-html: -o requires an output path');
    return 2;
  }
  if (!input) {
    console.error('usage: pack-html.mjs <page.html> [-o out.html] [--allow-local-media]');
    return 2;
  }
  const output = resolve(oIdx >= 0 ? args[oIdx + 1] : input.replace(/\.html?$/i, '') + '.packed.html');
  try {
    const { bytes } = packFile(input, output, { allowLocalMedia: args.includes('--allow-local-media') });
    console.log(`packed ${output} (${(bytes / 1024).toFixed(1)} KB)`);
    return 0;
  } catch (err) {
    if (err instanceof PackError || err.code === 'ENOENT') {
      console.error(`pack-html: ${err.message}`);
      return 1;
    }
    throw err;
  }
}

if (process.argv[1] && existsSync(resolve(process.argv[1])) && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv);
