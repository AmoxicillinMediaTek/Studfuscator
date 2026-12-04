#!/usr/bin/env node
'use strict';

/**
 * Studfuscator test suite.
 *
 *   node test/run-tests.js [case-filter]
 *
 * Every file in `test/cases` is run twice:
 *
 *   1. directly with the reference Lua 5.1 interpreter (expected behaviour)
 *   2. after obfuscation, inside the generated virtual machine, once per
 *      build seed in `SEEDS`
 *
 * A case passes when the obfuscated program prints exactly what the original
 * printed and exits with the same status.  Additional structural checks make
 * sure every protection layer is really present in the output and that two
 * builds of the same input are not identical.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { obfuscate, WATERMARK } = require('../cli.js');

const CASES_DIR = path.join(__dirname, 'cases');
const SEEDS = [1, 7, 20240101, 0xdeadbeef % 0xffffffff];
const INTERPRETERS = ['lua5.1', 'lua5', 'lua', 'luajit'];

function findInterpreter() {
  for (const name of INTERPRETERS) {
    const probe = spawnSync(name, ['-v'], { encoding: 'utf8' });
    const text = `${probe.stdout || ''}${probe.stderr || ''}`;
    if (!probe.error && /Lua/i.test(text)) return { name, version: text.trim().split('\n')[0] };
  }
  return null;
}

/**
 * Plain-Lua stand-ins for the compile time macros, so a case that uses them
 * can also be executed by the reference interpreter.  These definitions match
 * the observable behaviour of the expansions in `src/macro-processor.js`.
 */
const MACRO_PRELUDE = [
  'STUDNUMBERS=function(x) return x end',
  'STUDSTRING=function(s) return s end',
  'STUDFUNCTIONS=function(f) return f end',
  'STUDVARIABLES=function(a,b) if b~=nil then return b end return a end',
  'STUDTABLES=function(t) return t end',
  'STUDCONTROLFLOW=function(c,a,b) if a~=nil or b~=nil then if c then return a else return b end end ' +
    'if c then return 1 else return 0 end end',
].join(' ');

const MACRO_USE = /\bSTUD(?:NUMBERS|STRING|FUNCTIONS|VARIABLES|TABLES|CONTROLFLOW)\s*\(/;

function run(interpreter, file, prelude) {
  const args = prelude ? ['-e', prelude, file] : [file];
  const res = spawnSync(interpreter, args, { encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
  if (res.error) throw res.error;
  return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
}

function firstDifference(a, b) {
  const left = a.split('\n');
  const right = b.split('\n');
  const n = Math.max(left.length, right.length);
  for (let i = 0; i < n; i++) {
    if (left[i] !== right[i]) {
      return `line ${i + 1}\n      expected: ${JSON.stringify(left[i] === undefined ? '<eof>' : left[i])}\n      actual:   ${JSON.stringify(right[i] === undefined ? '<eof>' : right[i])}`;
    }
  }
  return 'outputs are identical';
}

function main() {
  const filter = process.argv[2];
  const lua = findInterpreter();
  if (!lua) {
    process.stderr.write('no Lua interpreter found (looked for ' + INTERPRETERS.join(', ') + ')\n');
    process.exitCode = 2;
    return;
  }

  const cases = fs
    .readdirSync(CASES_DIR)
    .filter((f) => f.endsWith('.lua'))
    .filter((f) => !filter || f.includes(filter))
    .sort();

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studfuscator-test-'));
  let passed = 0;
  const failures = [];

  process.stdout.write(`Studfuscator tests - interpreter: ${lua.name} (${lua.version})\n`);
  process.stdout.write(`cases: ${cases.length}, builds per case: ${SEEDS.length}\n\n`);

  for (const name of cases) {
    const file = path.join(CASES_DIR, name);
    const source = fs.readFileSync(file, 'latin1');
    const expected = run(lua.name, file, MACRO_USE.test(source) ? MACRO_PRELUDE : null);
    const problems = [];

    if (expected.status !== 0) {
      process.stdout.write(`  ${name}: reference interpreter failed, skipping\n`);
      failures.push({ name, problems: ['reference run failed: ' + expected.stderr.split('\n')[0]] });
      continue;
    }

    const builds = [];
    for (const seed of SEEDS) {
      let result;
      try {
        result = obfuscate(source, { name, seed });
      } catch (err) {
        problems.push(`seed ${seed}: build error: ${err.message}`);
        continue;
      }
      builds.push(result.lua);

      const outFile = path.join(tmp, `${name.replace(/\.lua$/, '')}-${seed}.lua`);
      fs.writeFileSync(outFile, result.lua, 'latin1');
      let actual;
      try {
        actual = run(lua.name, outFile);
      } catch (err) {
        problems.push(`seed ${seed}: interpreter error: ${err.message}`);
        continue;
      }

      if (actual.status !== expected.status) {
        problems.push(`seed ${seed}: exit status ${actual.status} != ${expected.status}\n      stderr: ${actual.stderr.split('\n').slice(0, 3).join(' | ')}`);
      } else if (actual.stdout !== expected.stdout) {
        problems.push(`seed ${seed}: stdout mismatch - ${firstDifference(expected.stdout, actual.stdout)}`);
      }

      // structural checks: the protections must be visible in the output
      if (!/function/.test(result.lua)) problems.push(`seed ${seed}: output contains no functions`);
      if (result.lua.length < 2000) problems.push(`seed ${seed}: output suspiciously small (${result.lua.length} bytes)`);

      // the watermark leads, then the protected program is folded onto one
      // line, nothing is left to read
      const lines = result.lua.replace(/\n$/, '').split('\n');
      if (result.stats.lines !== 2 || lines.length !== 2
          || lines[0] !== `-- ${WATERMARK}` || lines[1].length === 0) {
        problems.push(`seed ${seed}: expected watermark line + one code line (${lines.length} lines)`);
      }
    }

    if (builds.length > 1) {
      const unique = new Set(builds);
      if (unique.size !== builds.length) problems.push('two builds with different seeds produced identical output');
    }

    // No user declaration may leak: locals, named functions, globals and
    // method names are all rewritten by the compiler.
    const declared = new Set();
    for (const m of source.matchAll(/\blocal\s+([A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_]*)*)/g)) {
      for (const n of m[1].split(',')) declared.add(n.trim());
    }
    for (const m of source.matchAll(/\bfunction\s+([A-Za-z_][A-Za-z0-9_]*(?:[.:][A-Za-z_][A-Za-z0-9_]*)?)/g)) {
      for (const n of m[1].split(/[.:]/)) declared.add(n);
    }
    const reserved = new Set(['function', 'return', 'local', 'while', 'repeat', 'elseif', 'until']);
    const leaked = [...declared].filter(
      (id) => id.length >= 5 && !reserved.has(id) && builds.some((b) => new RegExp(`\\b${id}\\b`).test(b))
    );
    if (leaked.length) problems.push(`source declarations leaked: ${leaked.slice(0, 5).join(', ')}`);

    if (problems.length === 0) {
      passed++;
      process.stdout.write(`  ${name}: ok (${SEEDS.length} builds)\n`);
    } else {
      process.stdout.write(`  ${name}: FAILED\n`);
      for (const p of problems) process.stdout.write(`    - ${p}\n`);
      failures.push({ name, problems });
    }
  }

  fs.rmSync(tmp, { recursive: true, force: true });

  process.stdout.write(`\n${passed}/${cases.length} cases passed\n`);
  if (failures.length) {
    process.stdout.write(`${failures.length} failing case(s)\n`);
    process.exitCode = 1;
  }
}

main();
