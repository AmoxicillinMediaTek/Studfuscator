'use strict';

/**
 * Studfuscator - reusable programmatic API.
 *
 *   const { obfuscate } = require('./src/api');
 *   const result = await obfuscate('print("Hello World")');
 *   console.log(result.code);
 *
 * This module is a thin, dependency free front end over the engine that
 * already exists in `cli.js`: the same language detector, the same Luau
 * transpiler, the same token based minifier, the same bytecode compiler and
 * every protection pass in the same order.  Nothing is reimplemented here and
 * nothing can be switched off - a build either runs the whole pipeline or
 * fails, exactly like the CLI.
 *
 * Two execution modes are offered:
 *
 *   obfuscate(source, options)          runs the engine in this process
 *   obfuscateInWorker(source, options)  runs it in a worker thread, so the
 *                                       caller's event loop stays free
 *
 * The Discord bot uses the worker mode; the CLI keeps using its own `main()`.
 */

const path = require('path');

const { obfuscate: engineObfuscate } = require('../cli.js');
const { detect } = require('./language-detector');

/** Hard input ceiling for this API (uploads). */
const MAX_SOURCE_BYTES = 5 * 1024 * 1024;

/** Ceiling for a single Discord message body (direct text). */
const MAX_TEXT_BYTES = 100 * 1024;

const WORKER_PATH = path.join(__dirname, 'obfuscate-worker.js');

/** Build an `Error` carrying a stable machine readable `code`. */
function apiError(code, message, extra) {
  const err = new Error(message);
  err.code = code;
  if (extra) Object.assign(err, extra);
  return err;
}

/**
 * Accept a `string` or a `Buffer` (decoded as latin1 so every byte of the
 * original file survives; the engine reads files the same way).
 */
function normalizeSource(source) {
  if (typeof source === 'string') return source;
  if (Buffer.isBuffer(source)) return source.toString('latin1');
  if (source instanceof Uint8Array) return Buffer.from(source).toString('latin1');
  throw apiError('ERR_INVALID_SOURCE', 'source must be a string or a Buffer');
}

/**
 * Detect the dialect without running the pipeline.  Cheap and synchronous:
 * the detector only lexes the source (three passes, cheapest first).
 *
 * @returns {{language: string, dialect: string, compatible: string[],
 *            features: Array, runtime: string[]}}
 */
function detectSource(source, options) {
  const text = normalizeSource(source);
  const opts = options || {};
  return detect(text, { filename: opts.name || 'input.lua' });
}

/**
 * Obfuscate `source` and return the protected program.
 *
 * @param {string|Buffer} source Lua 5.1 or Luau source text
 * @param {object} [options]
 *   @param {string}   [options.name]         file name used in diagnostics
 *   @param {number}   [options.seed]          deterministic build seed
 *   @param {number}   [options.maxBytes]      input ceiling (default 5 MiB)
 *   @param {Function} [options.onProgress]    called with each pipeline step
 *   @param {Function} [options.onWarning]     called with each warning line
 * @returns {Promise<{code: string, language: string, bytes: number,
 *                    stats: object, steps: string[], warnings: string[]}>}
 */
async function obfuscate(source, options) {
  const opts = options || {};
  const text = normalizeSource(source);
  const bytes = Buffer.byteLength(text, 'latin1');
  const max = typeof opts.maxBytes === 'number' ? opts.maxBytes : MAX_SOURCE_BYTES;

  if (bytes === 0) throw apiError('ERR_EMPTY_SOURCE', 'the source is empty');
  if (bytes > max) {
    throw apiError(
      'ERR_SOURCE_TOO_LARGE',
      `the source is ${bytes} bytes; the limit is ${max} bytes`,
      { bytes, max }
    );
  }

  const steps = [];
  const warnings = [];

  // Hand the event loop back once so a caller can paint a "processing" state
  // before the compiler starts burning CPU.
  await new Promise((resolve) => setImmediate(resolve));

  const result = engineObfuscate(text, {
    name: opts.name || 'input.lua',
    seed: opts.seed,
    log: (line) => {
      steps.push(line);
      if (opts.onProgress) opts.onProgress(line);
    },
    warn: (line) => {
      warnings.push(line);
      if (opts.onWarning) opts.onWarning(line);
    },
  });

  return {
    code: result.lua,
    language: result.stats.language,
    bytes: Buffer.byteLength(result.lua, 'latin1'),
    stats: result.stats,
    steps,
    warnings,
  };
}

/**
 * A small pool of worker threads running the engine.
 *
 * One worker per job (nothing is shared between two jobs), at most
 * `concurrency` jobs at a time, a hard timeout and a bounded queue.  This is
 * what keeps the bot responsive: the parent process only shuttles JSON.
 */
class Obfuscator {
  constructor(options) {
    const opts = options || {};
    this.concurrency = Math.max(1, opts.concurrency || 1);
    this.timeoutMs = opts.timeoutMs || 120000;
    this.maxQueue = Math.max(1, opts.maxQueue || 16);
    this.workerPath = opts.workerPath || WORKER_PATH;
    this.active = 0;
    this.queue = [];
  }

  /** Number of jobs waiting for a free slot. */
  get pending() {
    return this.queue.length;
  }

  /** `true` when `run()` would start immediately. */
  get idle() {
    return this.active < this.concurrency;
  }

  /**
   * Queue one obfuscation job.
   *
   * @returns {Promise<object>} the same shape `obfuscate()` resolves to
   */
  run(source, options) {
    const opts = options || {};
    const text = normalizeSource(source);
    const max = typeof opts.maxBytes === 'number' ? opts.maxBytes : MAX_SOURCE_BYTES;
    const bytes = Buffer.byteLength(text, 'latin1');
    if (bytes === 0) return Promise.reject(apiError('ERR_EMPTY_SOURCE', 'the source is empty'));
    if (bytes > max) {
      return Promise.reject(apiError(
        'ERR_SOURCE_TOO_LARGE',
        `the source is ${bytes} bytes; the limit is ${max} bytes`,
        { bytes, max }
      ));
    }
    if (this.queue.length >= this.maxQueue) {
      return Promise.reject(apiError('ERR_QUEUE_FULL', 'the obfuscation queue is full'));
    }

    return new Promise((resolve, reject) => {
      this.queue.push({ text, opts, resolve, reject });
      this._pump();
    });
  }

  _pump() {
    while (this.active < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift();
      this.active += 1;
      this._spawn(job).then(
        (result) => {
          this.active -= 1;
          this._pump();
          job.resolve(result);
        },
        (err) => {
          this.active -= 1;
          this._pump();
          job.reject(err);
        }
      );
    }
  }

  _spawn(job) {
    // Loaded lazily so the module can be required in environments where
    // worker threads are unavailable; `obfuscate()` keeps working regardless.
    const { Worker } = require('worker_threads');

    return new Promise((resolve, reject) => {
      let settled = false;
      const worker = new Worker(this.workerPath, {
        workerData: {
          source: job.text,
          name: job.opts.name || 'input.lua',
          seed: job.opts.seed,
        },
      });

      let timer = null;

      const finish = (err, result) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        worker.terminate().catch(() => {});
        if (err) reject(err);
        else resolve(result);
      };

      timer = setTimeout(() => {
        finish(apiError('ERR_TIMEOUT', `obfuscation timed out after ${this.timeoutMs} ms`));
      }, this.timeoutMs);
      if (timer.unref) timer.unref();

      worker.on('message', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'progress') {
          if (job.opts.onProgress) job.opts.onProgress(msg.line);
          return;
        }
        if (msg.type === 'done') {
          finish(null, msg.result);
          return;
        }
        if (msg.type === 'error') {
          finish(apiError(msg.code || 'ERR_ENGINE', msg.message || 'obfuscation failed'));
        }
      });

      worker.on('error', (err) => finish(apiError('ERR_WORKER', err.message)));
      worker.on('exit', (code) => {
        if (code !== 0) finish(apiError('ERR_WORKER', `the obfuscation worker exited with code ${code}`));
      });
    });
  }

  /** Reject everything still queued (used on shutdown). */
  close() {
    const queued = this.queue.splice(0, this.queue.length);
    for (const job of queued) {
      job.reject(apiError('ERR_SHUTDOWN', 'the obfuscator is shutting down'));
    }
  }
}

/**
 * One-shot worker based build.  Convenient for a single request; use
 * `new Obfuscator({ concurrency })` when serving many.
 */
async function obfuscateInWorker(source, options) {
  const opts = options || {};
  const pool = new Obfuscator({ concurrency: 1, timeoutMs: opts.timeoutMs, maxQueue: 1 });
  try {
    return await pool.run(source, opts);
  } finally {
    pool.close();
  }
}

module.exports = {
  obfuscate,
  obfuscateInWorker,
  Obfuscator,
  detectSource,
  normalizeSource,
  apiError,
  MAX_SOURCE_BYTES,
  MAX_TEXT_BYTES,
  WORKER_PATH,
};
