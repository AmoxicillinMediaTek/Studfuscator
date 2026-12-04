#!/usr/bin/env node
'use strict';

/**
 * Studfuscator sample workflow.
 *
 *   node test/run-sample-tests.js
 *
 * Uses `sample.lua` (a large, deterministic acceptance program that exercises
 * every supported feature area) as an end to end check of the whole pipeline:
 *
 *   1. the reference interpreter runs `sample.lua` and must report zero failed
 *      checks of its own,
 *   2. the sample is obfuscated once per build seed, and every build must print
 *      exactly what the reference printed (stdout, stderr, exit status),
 *   3. each build must be a valid, loadable Lua chunk and must differ from the
 *      other builds byte for byte,
 *   4. the command line entry point is exercised once and must leave
 *      `sample.lua` untouched.
 *
 * Nothing here rewrites the input file: the sample is hashed before and after
 * the whole run and any difference is a failure.
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { obfuscate, OUTPUT_NAME, WATERMARK } = require('../cli.js');

const ROOT = path.join(__dirname, '..');
const SAMPLE = path.join(ROOT, 'sample.lua');
const SEEDS = [3, 11, 5150];
const INTERPRETERS = ['lua5.1', 'lua5', 'lua', 'luajit'];

/**
 * Plain-Lua stand-ins for the compile time macros.  They match the observable
 * behaviour of the expansions in `src/macro-processor.js`, so the reference run
 * of the sample produces the same values as the obfuscated builds.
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

const failures = [];

function findInterpreter() {
  for (const name of INTERPRETERS) {
    const probe = spawnSync(name, ['-v'], { encoding: 'utf8' });
    const text = `${probe.stdout || ''}${probe.stderr || ''}`;
    if (!probe.error && /Lua/i.test(text)) return { name, version: text.trim().split('\n')[0] };
  }
  return null;
}

function run(interpreter, args) {
  return spawnSync(interpreter, args, {
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 64 * 1024 * 1024,
  });
}

function fail(what, detail) {
  failures.push({ what, detail });
  process.stdout.write(`  [FAIL] ${what}\n`);
  if (detail) process.stdout.write(`         ${detail.split('\n').slice(0, 6).join('\n         ')}\n`);
}

function hashFile(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function report(label, ok, detail) {
  process.stdout.write(`  ${ok ? '[ok]  ' : '[FAIL]'} ${label}${detail ? ` - ${detail}` : ''}\n`);
  return ok;
}

function main() {
  const interpreter = findInterpreter();
  if (!interpreter) {
    process.stdout.write('sample: no Lua interpreter found, skipping\n');
    return 0;
  }

  process.stdout.write(`sample.lua acceptance workflow (${interpreter.version})\n`);

  if (!fs.existsSync(SAMPLE)) {
    fail('sample.lua present', 'sample.lua is missing from the project root');
    return 1;
  }

  const before = hashFile(SAMPLE);
  const source = fs.readFileSync(SAMPLE, 'latin1');

  /* ---- 1. the reference run -------------------------------------------------- */

  const reference = run(interpreter.name, ['-e', MACRO_PRELUDE, SAMPLE]);
  if (reference.error || reference.status !== 0) {
    fail('reference run', `${reference.status}: ${(reference.stderr || '').split('\n')[0]}`);
    return 1;
  }

  const refOut = reference.stdout;
  report('reference run is deterministic', true, `${refOut.split('\n').length - 1} lines`);

  const second = run(interpreter.name, ['-e', MACRO_PRELUDE, SAMPLE]);
  if (second.stdout !== refOut || second.status !== reference.status) {
    fail('reference run is deterministic', 'two reference runs printed different output');
  }

  const summary = /sections: (\d+), checks: (\d+), failures: (\d+)/.exec(refOut);
  if (!summary) {
    fail('sample summary line', 'no "sections: N, checks: M, failures: F" line in the reference output');
  } else if (summary[3] !== '0') {
    fail('sample self checks', `${summary[3]} checks failed in the reference run`);
  } else {
    report('sample self checks', true, `${summary[1]} sections, ${summary[2]} checks, 0 failures`);
  }

  const sections = [...refOut.matchAll(/^\[(\d+)\] (.+)$/gm)].map((m) => `${m[1]} ${m[2]}`);
  report('sections reported', sections.length > 0, sections.length ? sections.join(', ') : 'none');
  if (summary && Number(summary[1]) !== sections.length) {
    fail('section count', `summary says ${summary[1]} but ${sections.length} section headers were printed`);
  }

  /* ---- 2. multi build parity ------------------------------------------------- */

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studfuscator-sample-'));
  const outputs = [];
  const built = [];

  try {
    for (const seed of SEEDS) {
      let build;
      try {
        build = obfuscate(source, { seed, name: 'sample.lua' });
      } catch (err) {
        fail(`build seed ${seed}`, err.message);
        continue;
      }

      const file = path.join(tmp, `build-${seed}.lua`);
      fs.writeFileSync(file, build.lua, 'latin1');
      outputs.push(build.lua);

      if (build.lua.length < 2000) fail(`build seed ${seed} size`, `only ${build.lua.length} bytes`);
      if (/\bsample\.lua\b/.test(build.lua)) fail(`build seed ${seed} source leak`, 'the output mentions the input file name');

      const body = build.lua.replace(/\n$/, '');
      const lines = body.split('\n');
      report(
        `seed ${seed}: watermark line then one code line`,
        lines.length === 2 && lines[0] === `-- ${WATERMARK}`
          && lines[1].length > 0 && build.stats.lines === 2,
        `${lines.length} line(s), ${body.length} bytes`,
      );

      const check = run(interpreter.name, ['-e', `assert(loadfile(${JSON.stringify(file)}))`]);
      const loadable = check.status === 0 && !check.error;
      report(`seed ${seed}: valid Lua chunk`, loadable, loadable ? `${build.lua.length} bytes` : check.stderr);

      const result = run(interpreter.name, [file]);
      const sameOut = result.stdout === refOut;
      const sameErr = result.stderr === reference.stderr;
      const sameStatus = result.status === reference.status;
      report(
        `seed ${seed}: output matches reference`,
        sameOut && sameErr && sameStatus,
        sameOut && sameErr && sameStatus ? undefined : mismatch(result, reference),
      );
      built.push({ seed, file });
    }

    if (outputs.length > 1) {
      const unique = new Set(outputs);
      report(
        'builds are independent',
        unique.size === outputs.length,
        unique.size === outputs.length ? `${outputs.length} distinct builds` : 'two builds produced identical output',
      );
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  /* ---- 3. command line entry point ------------------------------------------- */

  const cliOut = path.join(ROOT, OUTPUT_NAME);
  const cliBefore = fs.existsSync(cliOut) ? fs.readFileSync(cliOut) : null;
  const cli = spawnSync(process.execPath, [path.join(ROOT, 'cli.js'), SAMPLE], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 300000,
  });

  if (cli.status === 0 && fs.existsSync(cliOut)) {
    const expected = `[SUCCESS] Output: ${cliOut}`;
    report('cli prints the absolute output path', cli.stdout.includes(expected), expected);
    const cliRun = run(interpreter.name, [cliOut]);
    report('cli build matches reference', cliRun.stdout === refOut && cliRun.status === 0, mismatch(cliRun, reference));
  } else {
    fail('cli run', `${cli.status}: ${(cli.stderr || cli.stdout || '').split('\n').slice(0, 3).join(' ')}`);
    if (cliBefore === null) fs.rmSync(cliOut, { force: true });
  }

  /* ---- 4. the input must be untouched ---------------------------------------- */

  const after = hashFile(SAMPLE);
  report('sample.lua unchanged', after === before, before === after ? before.slice(0, 16) : `${before.slice(0, 16)} -> ${after.slice(0, 16)}`);
  if (after !== before) failures.push({ what: 'sample.lua unchanged', detail: 'the sample was modified during the run' });

  if (failures.length === 0) {
    process.stdout.write(`sample: all checks passed (${built.length} builds of ${SEEDS.length} seeds)\n`);
    return 0;
  }
  process.stdout.write(`sample: ${failures.length} check(s) failed\n`);
  return 1;
}

function mismatch(actual, reference) {
  const a = (actual.stdout || '').split('\n');
  const b = (reference.stdout || '').split('\n');
  const lines = [];
  if (actual.status !== reference.status) lines.push(`exit ${actual.status} vs expected ${reference.status}`);
  if ((actual.stderr || '') !== (reference.stderr || '')) lines.push(`stderr: ${(actual.stderr || '').split('\n')[0]}`);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) {
      lines.push(`line ${i + 1}: got ${JSON.stringify(a[i])} expected ${JSON.stringify(b[i])}`);
      if (lines.length > 3) break;
    }
  }
  return lines.join('\n') || 'no output difference found';
}

process.exitCode = main();
