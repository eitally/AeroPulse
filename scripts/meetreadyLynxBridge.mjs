#!/usr/bin/env node
/**
 * MeetReady Lynx Bridge CLI
 *
 * Zero-dependency Node 22 file watcher for FinishLynx / Hy-Tek timing laptops.
 * Watches a FinishLynx output folder for `*.lif` result files and `lynx.evt` heat
 * sheets, deduplicates by file mtime + size, and streams updates directly to
 * MeetReady's live `/api/meets/public/:slug/timer-pulse` endpoint.
 *
 * Usage:
 *   node scripts/meetreadyLynxBridge.mjs \
 *     --dir /path/to/finishlynx/output \
 *     --slug valley-classic-2026 \
 *     --token mr_tp_... \
 *     --origin https://meetready.app \
 *     --interval 2000
 *
 * Flags:
 *   --dir <path>       Directory to watch for *.lif and lynx.evt (default: current directory)
 *   --slug <slug>      MeetReady public meet slug (or env MEETREADY_MEET_SLUG)
 *   --token <token>    MeetReady timer pulse token (or env MEETREADY_TIMER_TOKEN)
 *   --origin <url>     MeetReady base origin (default: https://meetready.app or MEETREADY_ORIGIN)
 *   --interval <ms>    Poll interval in milliseconds (default: 2000, minimum: 500)
 *   --once             Run a single scan & upload pass, then exit
 *   --help, -h         Show usage help
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_ORIGIN = 'https://meetready.app';
const DEFAULT_INTERVAL_MS = 2000;
const MIN_INTERVAL_MS = 500;
const MAX_FILE_BYTES = 500 * 1024; // stay safely inside 512 KB API limit

function printHelp() {
  console.log(`MeetReady Lynx Bridge — FinishLynx .lif & lynx.evt Live Uploader

Usage:
  node scripts/meetreadyLynxBridge.mjs --dir <folder> --slug <meet-slug> --token <mr_tp_...> [options]

Options:
  --dir <path>       FinishLynx output directory to monitor (default: ".")
  --slug <slug>      Public meet slug (env: MEETREADY_MEET_SLUG)
  --token <token>    Timer pulse token mr_tp_... (env: MEETREADY_TIMER_TOKEN)
  --origin <url>     MeetReady server origin (default: ${DEFAULT_ORIGIN}, env: MEETREADY_ORIGIN)
  --interval <ms>    Polling interval in ms (default: ${DEFAULT_INTERVAL_MS}, min: ${MIN_INTERVAL_MS})
  --once             Scan directory once, upload changed files, and exit
  -h, --help         Display this help message
`);
}

function parseCliArgs(argv) {
  const opts = {
    dir: '.',
    slug: process.env.MEETREADY_MEET_SLUG || '',
    token: process.env.MEETREADY_TIMER_TOKEN || '',
    origin: process.env.MEETREADY_ORIGIN || DEFAULT_ORIGIN,
    intervalMs: DEFAULT_INTERVAL_MS,
    once: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--once') {
      opts.once = true;
    } else if (arg === '--dir' && i + 1 < argv.length) {
      opts.dir = argv[++i];
    } else if (arg.startsWith('--dir=')) {
      opts.dir = arg.slice('--dir='.length);
    } else if (arg === '--slug' && i + 1 < argv.length) {
      opts.slug = argv[++i];
    } else if (arg.startsWith('--slug=')) {
      opts.slug = arg.slice('--slug='.length);
    } else if (arg === '--token' && i + 1 < argv.length) {
      opts.token = argv[++i];
    } else if (arg.startsWith('--token=')) {
      opts.token = arg.slice('--token='.length);
    } else if (arg === '--origin' && i + 1 < argv.length) {
      opts.origin = argv[++i];
    } else if (arg.startsWith('--origin=')) {
      opts.origin = arg.slice('--origin='.length);
    } else if (arg === '--interval' && i + 1 < argv.length) {
      const parsed = Number(argv[++i]);
      if (Number.isFinite(parsed)) {
        opts.intervalMs = Math.max(MIN_INTERVAL_MS, Math.round(parsed));
      }
    } else if (arg.startsWith('--interval=')) {
      const parsed = Number(arg.slice('--interval='.length));
      if (Number.isFinite(parsed)) {
        opts.intervalMs = Math.max(MIN_INTERVAL_MS, Math.round(parsed));
      }
    }
  }

  opts.dir = path.resolve(opts.dir || '.');
  opts.slug = String(opts.slug || '').trim().toLowerCase();
  opts.token = String(opts.token || '').trim();
  opts.origin = String(opts.origin || DEFAULT_ORIGIN).trim().replace(/\/+$/, '');
  return opts;
}

function logLine(level, msg) {
  const ts = new Date().toISOString();
  const fn = level === 'ERROR' ? console.error : console.log;
  fn(`[${ts}] [MeetReady Lynx Bridge] [${level}] ${msg}`);
}

function classifyWatchFile(fileName) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.lif')) return 'LIF';
  if (lower === 'lynx.evt') return 'EVT';
  return null;
}

async function uploadPulseFile({ endpointUrl, token, filePath, fileName, kind }) {
  const content = fs.readFileSync(filePath, 'utf8');
  if (!content.trim()) {
    return { skipped: true, reason: 'empty file' };
  }
  const byteLength = Buffer.byteLength(content, 'utf8');
  if (byteLength > MAX_FILE_BYTES) {
    logLine('WARN', `Skipping ${fileName} (${byteLength} bytes exceeds ${MAX_FILE_BYTES} byte cap).`);
    return { skipped: true, reason: 'too large' };
  }

  const payload = kind === 'LIF' ? { rawLifText: content } : { rawEvtText: content };
  const response = await fetch(endpointUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-MeetReady-Timer-Token': token,
      'User-Agent': 'MeetReady-Lynx-Bridge/1.0',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  const bodyText = await response.text();
  let parsed = null;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    parsed = null;
  }

  if (!response.ok || !parsed?.ok) {
    const errMsg = parsed?.error || bodyText.slice(0, 160) || `HTTP ${response.status}`;
    throw new Error(`HTTP ${response.status}: ${errMsg}`);
  }

  const mergedRows = typeof parsed.mergedRowsCount === 'number' ? parsed.mergedRowsCount : 0;
  const headline = parsed?.meet?.scoreboard?.clinchHeadline || parsed?.meet?.nowOnTrackLabel || '';
  logLine(
    'INFO',
    `Synced ${fileName} (${kind}) -> ${mergedRows} rows merged${headline ? ` · ${headline}` : ''}`
  );
  return { skipped: false };
}

async function scanDirectoryOnce({ dir, endpointUrl, token, seenFingerprints }) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    logLine('ERROR', `Unable to read directory "${dir}": ${err instanceof Error ? err.message : String(err)}`);
    return { uploaded: 0, errors: 1 };
  }

  // Upload lynx.evt before *.lif so heat lists exist before results merge
  const candidates = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const kind = classifyWatchFile(entry.name);
    if (!kind) continue;
    candidates.push({
      kind,
      fileName: entry.name,
      filePath: path.join(dir, entry.name),
    });
  }

  candidates.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'EVT' ? -1 : 1;
    return a.fileName.localeCompare(b.fileName);
  });

  let uploaded = 0;
  let errors = 0;

  for (const item of candidates) {
    let stat;
    try {
      stat = fs.statSync(item.filePath);
    } catch {
      continue;
    }

    const fingerprint = `${Math.trunc(stat.mtimeMs)}:${stat.size}`;
    if (seenFingerprints.get(item.filePath) === fingerprint) {
      continue;
    }

    try {
      const res = await uploadPulseFile({
        endpointUrl,
        token,
        filePath: item.filePath,
        fileName: item.fileName,
        kind: item.kind,
      });
      seenFingerprints.set(item.filePath, fingerprint);
      if (!res.skipped) uploaded += 1;
    } catch (err) {
      errors += 1;
      logLine(
        'ERROR',
        `Failed to sync ${item.fileName} (will retry on next poll): ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  return { uploaded, errors };
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  if (!opts.slug) {
    console.error('Error: --slug (or MEETREADY_MEET_SLUG) is required. Run with --help for usage.');
    process.exit(1);
  }
  if (!opts.token) {
    console.error('Error: --token (or MEETREADY_TIMER_TOKEN) is required. Run with --help for usage.');
    process.exit(1);
  }
  if (!fs.existsSync(opts.dir) || !fs.statSync(opts.dir).isDirectory()) {
    console.error(`Error: watch directory does not exist: ${opts.dir}`);
    process.exit(1);
  }

  const endpointUrl = `${opts.origin}/api/meets/public/${encodeURIComponent(opts.slug)}/timer-pulse`;
  const seenFingerprints = new Map();

  logLine(
    'INFO',
    `Watching "${opts.dir}" -> ${endpointUrl} (interval: ${opts.intervalMs}ms${opts.once ? ', single-pass' : ''})`
  );

  if (opts.once) {
    const { uploaded, errors } = await scanDirectoryOnce({
      dir: opts.dir,
      endpointUrl,
      token: opts.token,
      seenFingerprints,
    });
    logLine('INFO', `Single pass complete (${uploaded} uploaded, ${errors} errors).`);
    process.exit(errors > 0 ? 1 : 0);
  }

  let running = true;
  let scanning = false;

  const tick = async () => {
    if (!running || scanning) return;
    scanning = true;
    try {
      await scanDirectoryOnce({
        dir: opts.dir,
        endpointUrl,
        token: opts.token,
        seenFingerprints,
      });
    } finally {
      scanning = false;
    }
  };

  await tick();
  const timer = setInterval(() => {
    void tick();
  }, opts.intervalMs);

  const shutdown = (signal) => {
    if (!running) return;
    running = false;
    clearInterval(timer);
    logLine('INFO', `Received ${signal}; shutting down MeetReady Lynx Bridge.`);
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  logLine('ERROR', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
