#!/usr/bin/env node
// Provision the offline Transformers.js runtime + ONNX models used by the "本地 AI" engine.
//
// Usage:
//   node scripts/provision-transformers.mjs                   # runtime + opus-mt q8 (default, ~240 MB)
//   node scripts/provision-transformers.mjs --dtypes=fp32     # add WebGPU (fp32) weights (~850 MB, optional)
//   node scripts/provision-transformers.mjs --dtypes=q8,fp32  # both precisions
//   node scripts/provision-transformers.mjs --only=runtime  # only the browser runtime (~22 MB)
//   node scripts/provision-transformers.mjs --force         # re-download everything
//
// Everything lands in vendor/ and is ignored by git (see .gitignore); vendor/MANIFEST.json
// records bytes + sha256 of every provisioned file so a fresh clone can be verified.
//
// Downloads use the system `curl` when available (it honours HTTP(S)_PROXY and survives restricted
// networks where Node's fetch cannot reach huggingface.co); otherwise a built-in fetch streaming
// downloader is used. Sizes and sha256 (Hugging Face LFS etag) are always verified when known.

import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = path.join(ROOT, 'vendor');
const CURL = process.platform === 'win32' ? 'curl.exe' : 'curl';
const HAS_CURL = (() => {
  try {
    return spawnSync(CURL, ['--version'], { stdio: 'ignore', windowsHide: true }).status === 0;
  } catch {
    return false;
  }
})();

export const RUNTIME_VERSION = '3.8.1'; // v3 is the last line shipping a self-contained ESM bundle + ORT wasm in dist/
export const RUNTIME_BASE = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${RUNTIME_VERSION}/dist/`;
export const RUNTIME_FILES = [
  'transformers.min.js',
  'ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.jsep.mjs',
];

// Files every pipeline() call reads regardless of dtype.
export const MODEL_META_FILES = [
  'config.json',
  'generation_config.json',
  'special_tokens_map.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'vocab.json',
  'source.spm',
  'target.spm',
];

// dtype -> ONNX weights. Must stay in sync with DTYPE_BY_DEVICE in transformers-worker.js.
// fp16 is intentionally absent: ORT-web crashes on MarianMT fp16 and q8 decodes to garbage on WebGPU;
// only fp32 (WebGPU) and q8 (WASM) are verified working.
export const ONNX_FILES = {
  q8: ['onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'],
  fp32: ['onnx/encoder_model.onnx', 'onnx/decoder_model_merged.onnx'],
};
export const MODELS = ['Xenova/opus-mt-en-zh', 'Xenova/opus-mt-zh-en'];

const IDLE_TIMEOUT_MS = 45000; // abort a stalled fetch transfer instead of hanging forever
const ATTEMPTS = 4;

export function parseArgs(argv) {
  const opts = { only: 'all', dtypes: ['q8'], force: false, concurrency: 4 };
  for (const arg of argv) {
    if (arg === '--force') opts.force = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg.startsWith('--only=')) opts.only = arg.slice('--only='.length);
    else if (arg.startsWith('--dtypes=')) opts.dtypes = [...new Set(arg.slice('--dtypes='.length).split(',').filter((d) => d in ONNX_FILES))];
    else if (arg.startsWith('--concurrency=')) opts.concurrency = Math.max(1, Number(arg.slice('--concurrency='.length)) || 1);
    else throw new Error(`未知参数：${arg}`);
  }
  if (!['all', 'runtime', 'models'].includes(opts.only)) throw new Error(`--only 只支持 runtime / models / all：${opts.only}`);
  if (!opts.dtypes.length) opts.dtypes = ['q8'];
  return opts;
}

function rel(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/');
}

function mb(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function log(message) {
  process.stdout.write(`${message}\n`);
}

/** All files this provisioning run expects, in a stable order. */
export function buildPlan(opts) {
  const plan = [];
  if (opts.only !== 'models') {
    for (const file of RUNTIME_FILES) {
      plan.push({ url: RUNTIME_BASE + file, dest: path.join(VENDOR, 'transformers', file), group: 'runtime' });
    }
  }
  if (opts.only !== 'runtime') {
    for (const model of MODELS) {
      const base = `https://huggingface.co/${model}/resolve/main/`;
      const dir = path.join(VENDOR, 'models', ...model.split('/'));
      const files = [...MODEL_META_FILES, ...opts.dtypes.flatMap((dtype) => ONNX_FILES[dtype])];
      for (const file of files) {
        plan.push({ url: base + file, dest: path.join(dir, file), group: 'models', model, file });
      }
    }
  }
  return plan;
}

async function sha256File(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function parseHeadHeaders(raw) {
  const headers = {};
  for (const block of raw.replace(/\r/g, '').split('\n\n')) {
    for (const line of block.split('\n').slice(1)) {
      const i = line.indexOf(':');
      if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
    }
  }
  return headers;
}

function headersToMeta(headers) {
  if (!headers || !Object.keys(headers).length) return {};
  // content-length describes the *encoded* body when content-encoding is set; never compare it to decoded bytes.
  const encoded = Boolean(headers['content-encoding']);
  const size = Number(headers['x-linked-size'] || (encoded ? 0 : headers['content-length']) || 0) || null;
  const etag = (headers['x-linked-etag'] || '').replace(/^W\//, '').replace(/"/g, '');
  return { size, sha256: /^[0-9a-f]{64}$/i.test(etag) ? etag.toLowerCase() : null };
}

function probeWithCurl(url) {
  return new Promise((resolve) => {
    const child = spawn(CURL, ['-sS', '-I', '-L', '--max-time', '25', url], { windowsHide: true });
    let out = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => (out += chunk));
    child.on('error', () => resolve({}));
    child.on('close', () => resolve(headersToMeta(parseHeadHeaders(out))));
  });
}

/** HEAD the resolved URL to learn the expected size and (for LFS) sha256. Best effort. */
async function probeRemote(url) {
  if (HAS_CURL) return probeWithCurl(url);
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(20000) });
    if (!res.ok) return {};
    const headers = {
      'x-linked-size': res.headers.get('x-linked-size') || '',
      'x-linked-etag': res.headers.get('x-linked-etag') || '',
      'content-length': res.headers.get('content-length') || '',
      'content-encoding': res.headers.get('content-encoding') || '',
    };
    return headersToMeta(headers);
  } catch {
    return {};
  }
}

function downloadWithCurl(url, tmp) {
  return new Promise((resolve, reject) => {
    const child = spawn(CURL, [
      '-sS', '-L', '-f',
      '--retry', '2', '--retry-delay', '2',
      '--connect-timeout', '25',
      '--speed-time', '45', '--speed-limit', '1024',
      '-o', tmp, url,
    ], { windowsHide: true });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`curl 退出码 ${code}${stderr ? `：${stderr.trim().slice(-200)}` : ''}`));
    });
  });
}

async function downloadWithFetch(url, tmp, label) {
  const controller = new AbortController();
  let idle = null;
  const touch = () => {
    clearTimeout(idle);
    idle = setTimeout(() => controller.abort(new Error('传输超时')), IDLE_TIMEOUT_MS);
  };
  touch();
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // Progress percentage is only trustworthy for identity-encoded responses.
    const total = res.headers.get('content-encoding') ? 0 : Number(res.headers.get('content-length')) || 0;
    const out = createWriteStream(tmp);
    let bytes = 0;
    let lastPrinted = 0;
    try {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        touch();
        bytes += value.byteLength;
        if (!out.write(value)) await once(out, 'drain');
        if (total > 0) {
          const pct = Math.min(100, Math.floor((bytes / total) * 100));
          if (pct >= lastPrinted + 25) {
            lastPrinted = pct - (pct % 25);
            log(`  … ${label} ${lastPrinted}%`);
          }
        }
      }
      out.end();
      await once(out, 'finish');
    } catch (error) {
      out.destroy();
      await rm(tmp, { force: true });
      throw error;
    }
  } finally {
    clearTimeout(idle);
  }
}

async function downloadOnce(url, dest, label) {
  await mkdir(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.part`;
  await rm(tmp, { force: true });
  if (HAS_CURL) await downloadWithCurl(url, tmp);
  else await downloadWithFetch(url, tmp, label);
  const bytes = (await stat(tmp)).size;
  await rm(dest, { force: true });
  await rename(tmp, dest);
  return bytes;
}

async function downloadOne({ url, dest, label }) {
  const started = Date.now();
  const remote = await probeRemote(url);
  let lastError = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const done = existsSync(dest) ? (await stat(dest)).size : 0;
      if (done > 0) {
        const okSize = remote.size ? done === remote.size : true;
        const okHash = remote.sha256 ? (await sha256File(dest)) === remote.sha256 : true;
        if (okSize && okHash) {
          log(`  ==  ${label} 已存在且校验通过`);
          return { bytes: done, skipped: true };
        }
        await rm(dest, { force: true });
      }
      const bytes = await downloadOnce(url, dest, label);
      if (remote.size && bytes !== remote.size) throw new Error(`大小不符：${bytes} ≠ ${remote.size}`);
      if (remote.sha256) {
        const actual = await sha256File(dest);
        if (actual !== remote.sha256) throw new Error(`sha256 不符：${actual} ≠ ${remote.sha256}`);
      }
      log(`  ok  ${label} (${mb(bytes)}, ${((Date.now() - started) / 1000).toFixed(1)}s)`);
      return { bytes, skipped: false };
    } catch (error) {
      lastError = error;
      if (attempt < ATTEMPTS) log(`  !   ${label} 第 ${attempt} 次失败：${error.message}，重试…`);
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
  throw new Error(`${label} 下载失败：${lastError?.message}`);
}

async function runPool(tasks, concurrency) {
  let index = 0;
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    for (;;) {
      const current = index++;
      if (current >= tasks.length) return;
      await tasks[current]();
    }
  });
  await Promise.all(workers);
}

export async function writeManifest(opts) {
  const files = [];
  for (const entry of buildPlan(opts)) {
    if (!existsSync(entry.dest)) continue;
    const info = await stat(entry.dest);
    files.push({ path: rel(entry.dest), bytes: info.size, sha256: await sha256File(entry.dest), source: entry.url });
  }
  const manifest = {
    runtime: { package: '@huggingface/transformers', version: RUNTIME_VERSION, base: RUNTIME_BASE },
    dtypes: opts.dtypes,
    models: Object.fromEntries(MODELS.map((id) => [id, { base: `https://huggingface.co/${id}/resolve/main/` }])),
    files: files.sort((a, b) => a.path.localeCompare(b.path)),
  };
  const dest = path.join(VENDOR, 'MANIFEST.json');
  await mkdir(VENDOR, { recursive: true });
  await writeFile(dest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return dest;
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    log('用法：node scripts/provision-transformers.mjs [--only=runtime|models|all] [--dtypes=q8|fp32|q8,fp32] [--force] [--concurrency=4]');
    return;
  }
  const plan = buildPlan(opts);
  log(`目标目录：${VENDOR}（下载器：${HAS_CURL ? 'curl' : 'fetch'}）`);
  log(`运行库：@huggingface/transformers@${RUNTIME_VERSION} · 模型：${opts.only === 'runtime' ? '（跳过）' : `${MODELS.join(', ')} · dtype=${opts.dtypes.join(',')}`}`);
  const tasks = plan.map((entry) => async () => {
    const label = rel(entry.dest);
    if (opts.force) await rm(entry.dest, { force: true });
    return downloadOne({ ...entry, label });
  });
  await runPool(tasks, opts.concurrency);
  const manifest = await writeManifest(opts);
  log(`已写入 ${rel(manifest)}`);
}

const isEntry = (() => {
  try {
    const self = fileURLToPath(import.meta.url);
    const invoked = path.resolve(process.argv[1] || '');
    return process.platform === 'win32' ? self.toLowerCase() === invoked.toLowerCase() : self === invoked;
  } catch {
    return false;
  }
})();

if (isEntry) {
  main().catch((error) => {
    console.error(`\n资源补齐失败：${error.message}`);
    process.exitCode = 1;
  });
}
