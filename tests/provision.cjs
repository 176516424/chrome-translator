const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const scriptUrl = pathToFileURL(path.resolve(__dirname, '..', 'scripts', 'provision-transformers.mjs')).href;
let modulePromise;
const api = () => (modulePromise ||= import(scriptUrl));

const encoder = new TextEncoder();
function streamOf(chunks) {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

function failingStream(firstChunk, message) {
  let sent = false;
  return new ReadableStream({
    pull(controller) {
      if (!sent) {
        sent = true;
        controller.enqueue(encoder.encode(firstChunk));
      } else {
        controller.error(new Error(message));
      }
    },
  });
}

test('parseArgs: recognizes --verify and keeps CLI defaults', async () => {
  const { parseArgs } = await api();
  const base = parseArgs([]);
  assert.equal(base.verify, false);
  assert.deepEqual(base.dtypes, ['q8']);
  assert.equal(base.only, 'all');
  const verify = parseArgs(['--verify']);
  assert.equal(verify.verify, true);
  assert.equal(verify.only, 'all');
  const fp32 = parseArgs(['--verify', '--dtypes=fp32']);
  assert.equal(fp32.verify, true);
  assert.deepEqual(fp32.dtypes, ['fp32']);
  assert.throws(() => parseArgs(['--bogus']), /未知参数/);
});

test('buildPlan: --dtypes=fp32 yields exactly 4 ONNX entries', async () => {
  const { parseArgs, buildPlan } = await api();
  const plan = buildPlan(parseArgs(['--dtypes=fp32']));
  const onnx = plan.filter((entry) => entry.file && entry.file.endsWith('.onnx'));
  assert.equal(onnx.length, 4);
  const files = onnx.map((entry) => entry.file).sort();
  assert.deepEqual(files, [
    'onnx/decoder_model_merged.onnx',
    'onnx/decoder_model_merged.onnx',
    'onnx/encoder_model.onnx',
    'onnx/encoder_model.onnx',
  ]);
  for (const entry of onnx) {
    assert(entry.dest.split(path.sep).join('/').includes(`onnx/${path.posix.basename(entry.file)}`));
  }
  for (const model of ['Xenova/opus-mt-en-zh', 'Xenova/opus-mt-zh-en']) {
    const modelFiles = onnx.filter((entry) => entry.model === model).map((entry) => entry.file).sort();
    assert.deepEqual(modelFiles, ['onnx/decoder_model_merged.onnx', 'onnx/encoder_model.onnx']);
  }
  assert.equal(plan.filter((entry) => entry.group === 'models').length, 20);

  // q8 file names stay in sync with transformers-worker.js and settings.js.
  const q8 = buildPlan(parseArgs([])).filter((entry) => entry.file && entry.file.endsWith('.onnx')).map((entry) => entry.file).sort();
  assert.deepEqual(q8, [
    'onnx/decoder_model_merged_quantized.onnx',
    'onnx/decoder_model_merged_quantized.onnx',
    'onnx/encoder_model_quantized.onnx',
    'onnx/encoder_model_quantized.onnx',
  ]);
});

test('headersToMeta: sha256 etags and content-encoding handling', async () => {
  const { headersToMeta } = await api();
  const sha = 'ABCDEF0123456789'.repeat(4);
  assert.deepEqual(
    headersToMeta({ 'x-linked-etag': `"${sha}"`, 'x-linked-size': '123', 'content-length': '10' }),
    { size: 123, sha256: sha.toLowerCase() },
  );
  assert.deepEqual(
    headersToMeta({ 'x-linked-etag': `W/"${sha}"`, 'x-linked-size': '456', 'content-encoding': 'gzip', 'content-length': '12' }),
    { size: 456, sha256: sha.toLowerCase() },
  );
  // content-encoding makes content-length describe the encoded body, so it is ignored.
  assert.deepEqual(headersToMeta({ 'content-encoding': 'br', 'content-length': '999' }), { size: null, sha256: null });
  assert.deepEqual(headersToMeta({ 'content-length': '789' }), { size: 789, sha256: null });
  // Non-sha256 etags are not treated as content hashes.
  assert.deepEqual(headersToMeta({ 'x-linked-etag': '"abc"', 'x-linked-size': '5' }), { size: 5, sha256: null });
  assert.deepEqual(headersToMeta({}), {});
});

test('downloadWithFetch: sends Range for existing .part and appends 206', async () => {
  const { downloadWithFetch } = await api();
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'provision-fetch-'));
  try {
    const tmp = path.join(dir, 'model.onnx.part');
    await fsp.writeFile(tmp, 'abc');
    let seen;
    const logs = [];
    const fetchImpl = async (url, opts) => {
      seen = { url, headers: opts.headers };
      return new Response(streamOf(['def']), { status: 206, headers: { 'content-length': '3' } });
    };
    await downloadWithFetch('https://example.test/model.onnx', tmp, 'model', { fetchImpl, logImpl: (m) => logs.push(m) });
    assert.equal(seen.headers.Range, 'bytes=3-');
    assert.equal(await fsp.readFile(tmp, 'utf8'), 'abcdef');
    assert(logs.some((line) => line.includes('续传')));
    assert(logs.some((line) => line.includes('%')));
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('downloadWithFetch: sends no Range without .part and overwrites on 200', async () => {
  const { downloadWithFetch } = await api();
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'provision-fetch-'));
  try {
    const fresh = path.join(dir, 'fresh.part');
    let headers;
    const fetchImpl = async (url, opts) => {
      headers = opts.headers;
      return new Response(streamOf(['hello']), { status: 200, headers: { 'content-length': '5' } });
    };
    await downloadWithFetch('https://example.test/fresh', fresh, 'fresh', { fetchImpl, logImpl: () => {} });
    assert.equal(headers, undefined);
    assert.equal(await fsp.readFile(fresh, 'utf8'), 'hello');

    const existing = path.join(dir, 'existing.part');
    await fsp.writeFile(existing, 'old');
    let range;
    const fullFetch = async (url, opts) => {
      range = opts.headers?.Range;
      return new Response(streamOf(['new']), { status: 200, headers: { 'content-length': '3' } });
    };
    await downloadWithFetch('https://example.test/existing', existing, 'existing', { fetchImpl: fullFetch, logImpl: () => {} });
    assert.equal(range, 'bytes=3-');
    assert.equal(await fsp.readFile(existing, 'utf8'), 'new');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('downloadOnce: failed transfer keeps .part and the next attempt resumes', async () => {
  const { downloadOnce } = await api();
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'provision-resume-'));
  try {
    const dest = path.join(dir, 'weights.onnx');
    const tmp = `${dest}.part`;
    const ranges = [];
    let call = 0;
    const fetchImpl = async (url, opts) => {
      ranges.push(opts.headers?.Range ?? null);
      call++;
      if (call === 1) {
        return new Response(failingStream('abc', '连接中断'), { status: 200, headers: { 'content-length': '6' } });
      }
      return new Response(streamOf(['def']), { status: 206, headers: { 'content-length': '3' } });
    };
    await assert.rejects(
      downloadOnce('https://example.test/weights.onnx', dest, 'weights', { useCurl: false, fetchImpl, logImpl: () => {} }),
      /连接中断/,
    );
    assert(fs.existsSync(tmp));
    assert.equal(await fsp.readFile(tmp, 'utf8'), 'abc');
    assert(!fs.existsSync(dest));

    const bytes = await downloadOnce('https://example.test/weights.onnx', dest, 'weights', { useCurl: false, fetchImpl, logImpl: () => {} });
    assert.equal(bytes, 6);
    assert.deepEqual(ranges, [null, 'bytes=3-']);
    assert.equal(await fsp.readFile(tmp, 'utf8'), 'abcdef');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
