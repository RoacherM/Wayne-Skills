#!/usr/bin/env node
// Extract normalized 0..1 audio peak envelopes from media files using ffmpeg (stdlib only).
// Usage: node peaks.mjs <media-file> [--bars 96] [--max-seconds 300] [-o out.json]
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Downsample signed 16-bit little-endian PCM bytes into normalized [0, 1] peak bars.
 * Keeps quiet audio near 0 when overall peak <= 0.01 so silence is not boosted to noise.
 */
export function computePeaksFromPcm16(buffer, bars = 96) {
  if (!Number.isFinite(bars) || bars < 1) throw new Error(`invalid --bars value: ${bars}`);
  const n = Math.trunc(bars);
  const totalSamples = Math.floor((buffer?.length ?? 0) / 2);
  if (!totalSamples) return Array(n).fill(0);

  const raw = new Float64Array(n);
  let max = 0;
  for (let b = 0; b < n; b += 1) {
    const start = Math.floor((b * totalSamples) / n);
    const end = Math.max(start + 1, Math.floor(((b + 1) * totalSamples) / n));
    let bucketPeak = 0;
    for (let s = start; s < end && s < totalSamples; s += 1) {
      const amp = Math.abs(buffer.readInt16LE(s * 2)) / 32768;
      if (amp > bucketPeak) bucketPeak = amp;
    }
    raw[b] = bucketPeak;
    if (bucketPeak > max) max = bucketPeak;
  }

  const norm = max > 0.01 ? max : 1;
  return Array.from(raw, (v) => Math.round(Math.min(1, v / norm) * 1000) / 1000);
}

/** Run ffmpeg to extract mono 8 kHz s16le PCM and return peak envelope array. */
export function extractPeaks(input, { bars = 96, maxSeconds = 300, ffmpegBin = 'ffmpeg' } = {}) {
  if (!Number.isFinite(bars) || bars < 1) throw new Error(`invalid --bars value: ${bars}`);
  if (!Number.isFinite(maxSeconds) || maxSeconds <= 0) throw new Error(`invalid --max-seconds value: ${maxSeconds}`);
  const args = [
    '-v', 'error',
    '-t', String(maxSeconds),
    '-i', input,
    '-vn', '-ac', '1', '-ar', '8000',
    '-f', 's16le', '-',
  ];
  const res = spawnSync(ffmpegBin, args, { maxBuffer: 64 * 1024 * 1024 });
  if (res.error) {
    if (res.error.code === 'ENOENT') {
      const err = new Error(`ffmpeg binary not found (${ffmpegBin}); install ffmpeg or brew install ffmpeg`);
      err.code = 'NO_FFMPEG';
      throw err;
    }
    throw res.error;
  }
  const stderr = res.stderr?.toString('utf8') ?? '';
  if (res.status !== 0) {
    if (/does not contain any stream|Output file .* does not contain any stream/i.test(stderr)) {
      return Array(Math.max(1, Math.trunc(bars))).fill(0);
    }
    throw new Error(stderr.trim() || `ffmpeg failed with exit code ${res.status}`);
  }
  return computePeaksFromPcm16(res.stdout, bars);
}

function parseCli(argv) {
  let input = null;
  let out = null;
  let bars = 96;
  let maxSeconds = 300;
  const nextVal = (i, flag) => {
    if (i + 1 >= argv.length) throw new Error(`${flag} requires a value`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '-o' || a === '--out') { out = nextVal(i, a); i += 1; }
    else if (a === '--bars') { bars = Number(nextVal(i, a)); i += 1; }
    else if (a === '--max-seconds') { maxSeconds = Number(nextVal(i, a)); i += 1; }
    else if (!a.startsWith('-')) input = a;
  }
  if (!input) throw new Error('usage: peaks.mjs <media-file> [--bars 96] [--max-seconds 300] [-o out.json]');
  if (!Number.isFinite(bars) || bars < 1) throw new Error(`invalid --bars value: ${bars}`);
  if (!Number.isFinite(maxSeconds) || maxSeconds <= 0) throw new Error(`invalid --max-seconds value: ${maxSeconds}`);
  return { input, out, bars: Math.trunc(bars), maxSeconds };
}

if (process.argv[1] && existsSync(resolve(process.argv[1])) && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const opts = parseCli(process.argv.slice(2));
    const peaks = extractPeaks(opts.input, opts);
    const json = JSON.stringify(peaks);
    if (opts.out) writeFileSync(resolve(opts.out), `${json}\n`);
    else process.stdout.write(`${json}\n`);
  } catch (err) {
    console.error(`peaks: ${err.message}`);
    process.exitCode = 2;
  }
}
