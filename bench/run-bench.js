#!/usr/bin/env node
'use strict';

/**
 * Studfuscator - runtime benchmark suite.
 *
 *   node bench/run-bench.js [--iters 5] [--cases arithmetic,calls] [--seed 1234]
 *                           [--interpreter lua5.1] [--keep]
 *
 * For every case in `bench/cases` this builds three artifacts:
 *
 *   1. the original source,
 *   2. the minified source (same compiler, no VM),
 *   3. the protected output (full Studfuscator pipeline),
 *
 * and runs each one in a fresh interpreter process.  Each run is wrapped so
 * the wrapper reports:
 *
 *   init  - time to load/parse the artifact,
 *   run   - time to execute it (for the protected build this includes the VM
 *           start-up: HMAC verification, integrity seal, dispatch table),
 *   mem   - kilobytes allocated with the collector stopped (a proxy for GC
 *           pressure).
 *
 * The median of `--iters` runs is reported.  Results are also written to
 * `bench/results.json`.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { obfuscate } = require('../cli.js');
const { minify } = require('../src/minifier.js');

const ROOT = path.join(__dirname, '..');
const CASES = path.join(__dirname, 'cases');
const OUT = path.join(__dirname, 'out');
const RESULTS = path.join(__dirname, 'results.json');

function parseArgs(argv) {
  const opts = { iters: 5, seed: 1234, interpreter: 'lua5.1', cases: null, keep: false };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--iters') opts.iters = Math.max(1, Number(argv[++i]) || 1);
    else if (arg === '--seed') opts.seed = Number(argv[++i]) || 0;
    else if (arg === '--interpreter') opts.interpreter = argv[++i];
    else if (arg === '--cases') opts.cases = String(argv[++i] || '').split(',').filter(Boolean);
    else if (arg === '--keep') opts.keep = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return opts;
}

function luaString(value) {
  return JSON.stringify(String(value));
}

function writeWrapper(file, artifact, mode) {
  const body = mode === 'mem'
    ? [
      'local path = ' + luaString(artifact),
      'collectgarbage("collect")',
      'local m0 = collectgarbage("count")',
      'collectgarbage("stop")',
      'local chunk = assert(loadfile(path))',
      'local ok, err = pcall(chunk)',
      'local m1 = collectgarbage("count")',
      'collectgarbage("restart")',
      'if not ok then io.stderr:write("ERROR " .. tostring(err) .. "\\n") os.exit(1) end',
      'io.write(string.format("\\nBENCH mem=%.1f\\n", m1 - m0))',
    ]
    : [
      'local path = ' + luaString(artifact),
      'local t0 = os.clock()',
      'local chunk = assert(loadfile(path))',
      'local t1 = os.clock()',
      'local ok, err = pcall(chunk)',
      'local t2 = os.clock()',
      'if not ok then io.stderr:write("ERROR " .. tostring(err) .. "\\n") os.exit(1) end',
      'io.write(string.format("\\nBENCH init=%.6f run=%.6f\\n", t1 - t0, t2 - t1))',
    ];
  fs.writeFileSync(file, body.join('\n') + '\n', 'utf8');
}

function runArtifact(interpreter, artifact, mode) {
  const wrapper = path.join(OUT, `wrap-${path.basename(artifact)}.${mode}.lua`);
  writeWrapper(wrapper, artifact, mode);
  const result = spawnSync(interpreter, [wrapper], {
    encoding: 'utf8',
    timeout: 300000,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) throw new Error(`${interpreter}: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${path.basename(artifact)} failed (${result.status}): ${(result.stderr || '').slice(0, 400)}`);
  }
  const out = result.stdout || '';
  const bench = mode === 'mem'
    ? /BENCH mem=([\d.]+)/.exec(out)
    : /BENCH init=([\d.]+) run=([\d.]+)/.exec(out);
  const resultLine = /RESULT ([^\n]*)/.exec(out);
  if (!bench) throw new Error(`no BENCH line from ${path.basename(artifact)}: ${out.slice(-200)}`);
  return {
    init: mode === 'mem' ? 0 : Number(bench[1]),
    run: mode === 'mem' ? 0 : Number(bench[2]),
    mem: mode === 'mem' ? Number(bench[1]) : 0,
    result: resultLine ? resultLine[1].trim() : '',
    stdout: out,
  };
}

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function pct(value, base) {
  if (!base) return 'n/a';
  return `${(value / base * 100).toFixed(1)}%`;
}

function main() {
  const opts = parseArgs(process.argv);
  fs.mkdirSync(OUT, { recursive: true });

  const all = fs.readdirSync(CASES).filter((name) => name.endsWith('.lua')).sort();
  const cases = opts.cases ? all.filter((name) => opts.cases.includes(name.replace(/\.lua$/, ''))) : all;
  if (!cases.length) throw new Error('no benchmark cases selected');

  const rows = [];
  for (const name of cases) {
    const label = name.replace(/\.lua$/, '');
    const source = fs.readFileSync(path.join(CASES, name), 'latin1');

    const minified = minify(source, { name });
    const protectedBuild = obfuscate(source, { name, seed: opts.seed });

    const artifacts = {
      original: path.join(OUT, `${label}.original.lua`),
      minified: path.join(OUT, `${label}.minified.lua`),
      obfuscated: path.join(OUT, `${label}.obfuscated.lua`),
    };
    fs.writeFileSync(artifacts.original, source, 'latin1');
    fs.writeFileSync(artifacts.minified, minified.source, 'latin1');
    fs.writeFileSync(artifacts.obfuscated, protectedBuild.lua, 'latin1');

    const row = { case: label, artifacts: {}, bytes: {}, result: null, ok: true };
    for (const kind of Object.keys(artifacts)) {
      const times = [];
      let init = 0;
      let last = null;
      for (let i = 0; i < opts.iters; i += 1) {
        last = runArtifact(opts.interpreter, artifacts[kind], 'time');
        times.push(last.run);
        init += last.init;
      }
      const mem = runArtifact(opts.interpreter, artifacts[kind], 'mem');
      row.artifacts[kind] = {
        runMs: median(times) * 1000,
        initMs: (init / opts.iters) * 1000,
        memKb: mem.mem,
        result: last.result,
      };
      row.bytes[kind] = fs.statSync(artifacts[kind]).size;
      if (row.result === null) row.result = last.result;
      else if (row.result !== last.result) row.ok = false;
    }

    row.overhead = row.artifacts.original.runMs
      ? (row.artifacts.obfuscated.runMs / row.artifacts.original.runMs) * 100
      : 0;
    rows.push(row);
    process.stdout.write(`  built ${label}: ${row.artifacts.original.runMs.toFixed(2)} ms -> `
      + `${row.artifacts.obfuscated.runMs.toFixed(2)} ms (${row.overhead.toFixed(0)}%)`
      + `${row.ok ? '' : '  [RESULT MISMATCH]'}\n`);
  }

  const head = ['case', 'orig ms', 'min ms', 'obf ms', 'obf/orig', 'init ms', 'mem orig', 'mem obf', 'ok'];
  const table = rows.map((row) => [
    row.case,
    row.artifacts.original.runMs.toFixed(2),
    row.artifacts.minified.runMs.toFixed(2),
    row.artifacts.obfuscated.runMs.toFixed(2),
    pct(row.artifacts.obfuscated.runMs, row.artifacts.original.runMs),
    row.artifacts.obfuscated.initMs.toFixed(2),
    `${row.artifacts.original.memKb.toFixed(0)} KB`,
    `${row.artifacts.obfuscated.memKb.toFixed(0)} KB`,
    row.ok ? 'yes' : 'NO',
  ]);

  const widths = head.map((title, i) => Math.max(title.length, ...table.map((line) => line[i].length)));
  const render = (line) => line.map((cell, i) => cell.padEnd(widths[i])).join('  ');
  process.stdout.write(`\n${render(head)}\n${render(widths.map((w) => '-'.repeat(w)))}\n`);
  for (const line of table) process.stdout.write(`${render(line)}\n`);

  const totals = {
    originalMs: rows.reduce((a, r) => a + r.artifacts.original.runMs, 0),
    minifiedMs: rows.reduce((a, r) => a + r.artifacts.minified.runMs, 0),
    obfuscatedMs: rows.reduce((a, r) => a + r.artifacts.obfuscated.runMs, 0),
    initMs: rows.reduce((a, r) => a + r.artifacts.obfuscated.initMs, 0),
    originalMemKb: rows.reduce((a, r) => a + r.artifacts.original.memKb, 0),
    obfuscatedMemKb: rows.reduce((a, r) => a + r.artifacts.obfuscated.memKb, 0),
  };
  process.stdout.write(`\ntotal: original ${totals.originalMs.toFixed(1)} ms, minified ${totals.minifiedMs.toFixed(1)} ms, `
    + `obfuscated ${totals.obfuscatedMs.toFixed(1)} ms (${pct(totals.obfuscatedMs, totals.originalMs)}), `
    + `obfuscated init ${totals.initMs.toFixed(1)} ms\n`);
  process.stdout.write(`memory: original ${totals.originalMemKb.toFixed(0)} KB, obfuscated ${totals.obfuscatedMemKb.toFixed(0)} KB\n`);

  fs.writeFileSync(RESULTS, `${JSON.stringify({ date: new Date().toISOString(), options: opts, totals, rows }, null, 2)}\n`);
  process.stdout.write(`results: ${RESULTS}\n`);

  if (!opts.keep) {
    for (const name of fs.readdirSync(OUT)) {
      if (name.startsWith('wrap-')) fs.unlinkSync(path.join(OUT, name));
    }
  }
  if (rows.some((row) => !row.ok)) process.exitCode = 1;
}

try {
  main();
} catch (err) {
  process.stderr.write(`[!] ${err && err.message ? err.message : err}\n`);
  process.exitCode = 1;
}
