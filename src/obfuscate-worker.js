'use strict';

/**
 * Studfuscator - worker thread entry point.
 *
 * Runs exactly one obfuscation job on the engine in `cli.js` and streams the
 * pipeline steps back to the parent as they happen, so a caller (the Discord
 * bot) can show progress without its event loop ever blocking on the compiler.
 *
 *   parent -> worker   { source, name, seed }            (workerData)
 *   worker -> parent   { type: 'progress', line }
 *                      { type: 'done', result }
 *                      { type: 'error', code, message }
 *
 * The worker holds no state between jobs: a fresh thread is spawned per build
 * and terminated as soon as the result has been posted.
 */

const { parentPort, workerData } = require('worker_threads');

const { obfuscate } = require('./api');

async function main() {
  const data = workerData || {};
  try {
    const result = await obfuscate(data.source, {
      name: data.name,
      seed: data.seed,
      onProgress: (line) => parentPort.postMessage({ type: 'progress', line }),
    });
    parentPort.postMessage({ type: 'done', result });
  } catch (err) {
    parentPort.postMessage({
      type: 'error',
      code: (err && err.code) || 'ERR_ENGINE',
      message: (err && err.message) ? err.message : String(err),
    });
  }
}

main();
