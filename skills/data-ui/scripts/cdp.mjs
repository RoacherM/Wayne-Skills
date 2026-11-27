// Headless Chrome over CDP using Node built-ins only (WebSocket is global in Node >= 22).
// Every launch uses a throwaway --user-data-dir and is killed in finally; no window ever opens.
// Google Chrome comes first: chrome-headless-shell has no H.264 decoder, so real .mp4 renders black there.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  join(homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell'),
  join(homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell'),
  '/usr/bin/chromium',
];

export function findChrome() {
  if (process.env.DATA_UI_CHROME) {
    if (!existsSync(process.env.DATA_UI_CHROME)) throw new Error(`DATA_UI_CHROME not found: ${process.env.DATA_UI_CHROME}`);
    return process.env.DATA_UI_CHROME;
  }
  return CANDIDATES.find((p) => existsSync(p)) ?? null;
}

function launch(binary) {
  const profile = mkdtempSync(join(tmpdir(), 'data-ui-chrome-'));
  const args = [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars',
    '--disable-extensions', '--disable-background-networking', '--mute-audio', '--remote-debugging-port=0',
    '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required',
    `--user-data-dir=${profile}`, 'about:blank',
  ];
  const proc = spawn(binary, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('chrome did not print DevTools URL within 15s')), 15000);
    proc.on('error', (err) => { clearTimeout(timer); reject(err); });
    proc.stderr.on('data', (chunk) => {
      buf += chunk;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); reject(new Error(`chrome exited early (${code})`)); });
  });
  return { proc, profile, wsUrl };
}

function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  const rejectAll = (msg) => {
    for (const { reject } of pending.values()) reject(new Error(msg));
    pending.clear();
  };
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`)); else resolve(msg.result);
      return;
    }
    listeners.forEach((fn) => fn(msg));
  });
  ws.addEventListener('close', () => rejectAll('CDP websocket closed'));
  ws.addEventListener('error', () => rejectAll('CDP websocket error'));
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('CDP websocket failed')), { once: true });
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    id += 1;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return { opened, send, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, close: () => ws.close() };
}

// withBrowser(async (browser) => { const page = await browser.page(); ... })
export async function withBrowser(fn) {
  const binary = findChrome();
  if (!binary) throw new Error('No Chrome found. Set DATA_UI_CHROME or install chrome-headless-shell.');
  const { proc, profile, wsUrl } = launch(binary);
  let cdp = null;
  try {
    cdp = connect(await wsUrl);
    await cdp.opened;
    const browser = {
      async page() {
        const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
        return makePage(cdp, sessionId, targetId);
      },
    };
    return await fn(browser);
  } finally {
    cdp?.close();
    // Full Chrome keeps writing its profile until the process is gone; wait for exit before deleting it.
    const exited = proc.exitCode !== null || proc.signalCode !== null ? Promise.resolve() : new Promise((r) => proc.once('exit', r));
    proc.kill('SIGKILL');
    await exited;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

function makePage(cdp, sessionId, targetId) {
  const send = (method, params) => cdp.send(method, params, sessionId);
  const events = [];
  const waiters = [];
  const off = cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    events.push(msg);
    waiters.forEach((w) => { if (w.method === msg.method) w.resolve(msg.params); });
  });
  const waitFor = (method, ms = 20000) => new Promise((resolve, reject) => {
    const entry = { method, reject, resolve: null };
    const timer = setTimeout(() => {
      const i = waiters.indexOf(entry);
      if (i >= 0) waiters.splice(i, 1);
      reject(new Error(`timeout waiting for ${method}`));
    }, ms);
    entry.resolve = (p) => { clearTimeout(timer); resolve(p); };
    waiters.push(entry);
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(`page eval failed: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value;
  };
  return {
    send,
    evaluate,
    // Console errors, uncaught exceptions and every non-data/file request URL since the page opened.
    diagnostics() {
      const errors = [];
      const requests = [];
      for (const { method, params } of events) {
        if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
        if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(params.args.map((a) => a.value ?? a.description).join(' '));
        if (method === 'Log.entryAdded' && params.entry.level === 'error') errors.push(params.entry.text);
        if (method === 'Network.requestWillBeSent' && !/^(data|file|about|blob):/.test(params.request.url)) requests.push(params.request.url);
      }
      return { errors, requests };
    },
    async open(url, { width, height, scheme, dpr = 1 }) {
      await send('Page.enable');
      await send('Runtime.enable');
      await send('Network.enable');
      await send('Log.enable');
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false });
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
      const loaded = waitFor('Page.loadEventFired');
      await send('Page.navigate', { url });
      await loaded;
      // Fonts, then media first frames (capped at 3s so a broken source cannot hang the audit), then two frames.
      await evaluate(`document.fonts.ready.then(() => Promise.race([
        Promise.all([...document.querySelectorAll('video')].map((v) => v.readyState >= 2 ? 0 : new Promise((r) => { v.addEventListener('loadeddata', r, { once: true }); v.addEventListener('error', r, { once: true }); }))),
        new Promise((r) => setTimeout(r, 3000)),
      ])).then(() => Promise.all([...document.querySelectorAll('video')].filter((v) => v.paused && !v.poster && v.readyState >= 1 && v.currentTime === 0).map((v) => new Promise((r) => {
        // Paused poster-less video shows a black first frame; step to ~10% (<= 0.8s) so a real frame is captured.
        const done = setTimeout(r, 2000);
        v.addEventListener('seeked', () => { clearTimeout(done); r(); }, { once: true });
        v.currentTime = Math.min(0.8, (v.duration || 1) * 0.1);
      })))).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))`);
    },
    // fullPage: whole document (<= 16000px); selector: crop to that element's box; neither: viewport.
    async screenshot({ fullPage = false, selector = null } = {}) {
      let clip;
      if (selector) {
        const r = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: Math.ceil(r.width), height: Math.ceil(r.height) }; })()`);
        clip = { ...r, scale: 1 };
      } else if (fullPage) {
        const size = await evaluate('({ w: document.documentElement.scrollWidth, h: Math.min(document.documentElement.scrollHeight, 16000) })');
        clip = { x: 0, y: 0, width: size.w, height: size.h, scale: 1 };
      }
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: Boolean(clip), ...(clip ? { clip } : {}) });
      return Buffer.from(data, 'base64');
    },
    close: () => { off(); waiters.length = 0; return cdp.send('Target.closeTarget', { targetId }); },
  };
}
