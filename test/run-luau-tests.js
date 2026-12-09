#!/usr/bin/env node
'use strict';

/**
 * Studfuscator Luau workflow.
 *
 *   node test/run-luau-tests.js
 *
 * `sample.luau` is the Luau counterpart of `sample.lua`; it exercises every
 * construct the Luau front end accepts.  The suite checks the whole Luau path:
 *
 *   1. language detection classifies Lua and Luau sources from syntax alone,
 *      regardless of the file name, and reports the Luau features it found,
 *   2. the same sources that use no Luau syntax stay on the direct Lua path,
 *   3. the transpiled sample is valid Lua 5.1 that runs on a stock interpreter
 *      and reports zero failed self checks of its own,
 *   4. the sample survives the obfuscator once per build seed and every build
 *      prints exactly what the transpiled reference printed,
 *   5. Roblox/Luau runtime globals are preserved as references instead of
 *      being rewritten to something Lua 5.1 does not have,
 *   6. unsupported syntax fails with a clear, located compilation error, and
 *   7. the command line entry point reports detection, transpilation and the
 *      absolute output path, leaving `sample.luau` untouched.
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { obfuscate, OUTPUT_NAME, WATERMARK } = require('../cli.js');
const { detect, detectLanguage } = require('../src/language-detector');
const { Transpiler } = require('../src/luau-transpiler');
const { parse } = require('../src/parser');

const ROOT = path.join(__dirname, '..');
const SAMPLE = path.join(ROOT, 'sample.luau');
const SEEDS = [3, 11, 5150];
const INTERPRETERS = ['lua5.1', 'lua5', 'lua', 'luajit'];

/** Sources that must be recognised as Universal (Lua/Luau). */
const UNIVERSAL_PROBES = [
  ['print', 'print("Hello World")'],
  ['function', 'local function add(a, b)\n  return a + b\nend\nprint(add(10, 20))'],
  ['tables', 'local t = { 1, 2, 3 }\nt[4] = 4\nprint(#t, t[2])'],
  ['loops', 'local s = 0\nfor i = 1, 5 do s = s + i end\nlocal n = 0\nwhile n < 3 do n = n + 1 end\nprint(s, n)'],
  ['closures', 'local function counter()\n  local n = 0\n  return function() n = n + 1 return n end\nend\nlocal c = counter()\nprint(c(), c())'],
  ['generic-for', 'local t = { a = 1, b = 2 }\nfor k, v in pairs(t) do print(k, v) end'],
  ['multiple-returns', 'local function f() return 1, 2 end\nprint(f())'],
  ['metatable', 'local mt = { __index = function() return 5 end }\nprint(setmetatable({}, mt).anything)'],
  ['library', "local s = ('hello'):sub(2, 3)\nprint(s, math.floor(2.5))"],
  ['require', 'local m = require("module")\nprint(m)'],
];

/** Sources that are valid Lua 5.1 but depend on Lua-only runtime semantics. */
const LUA_PROBES = [
  ['io', 'local f = io.open("input.txt", "r")\nif f then f:close() end'],
  ['setfenv', 'local env = { print = print }\nsetfenv(1, env)\nprint("lua only")'],
  ['loadstring', 'local f = loadstring("return 1")\nprint(f())'],
];

/** Plain-grammar sources bound to the Roblox/Luau runtime, not Universal. */
const ROBLOX_PROBES = [
  ['roblox-game', 'local Players = game:GetService("Players")\nworkspace.Part.Anchored = true\nprint(type(game))'],
  ['roblox-instance', "local part = Instance.new('Part')\npart.Name = 'block'\nprint(part.Name)"],
  ['roblox-task', 'task.wait(0)\nprint(typeof(workspace))'],
];

/** Sources that must be recognised as Luau, with the feature tag to look for. */
const LUAU_PROBES = [
  ['annotation', 'local x: number = 1\nprint(x)', 'type-annotation'],
  ['return-type', 'local function f(): number return 1 end\nprint(f())', 'return-type-annotation'],
  ['cast', 'local y = (1 :: number) + 1\nprint(y)', 'type-cast'],
  ['type-alias', 'type Point = { x: number, y: number }\nprint(Point)', 'type-alias'],
  ['exported-type', 'export type Id = number\nprint(Id)', 'exported-type'],
  ['function-type', 'type F = (number) -> number\nprint(F)', 'function-type'],
  ['optional-type', 'local o: number? = nil\nprint(o)', 'optional-type'],
  ['generic-function', 'local function id<T>(x: T): T return x end\nprint(id(1))', 'generic-function'],
  ['attribute', '@native\nlocal function f() print(1) end\nf()', 'attribute'],
  ['const-binding', 'const X = 1\nprint(X)', 'const-binding'],
  ['compound-assignment', 'local a = 1\na += 2\nprint(a)', 'compound-assignment'],
  ['floor-division', 'print(7 // 2)', 'floor-division'],
  ['continue', 'for i = 1, 3 do if i == 2 then continue end print(i) end', 'continue'],
  ['string-interpolation', 'local n = 2\nprint(`n={n}`)', 'string-interpolation'],
  ['if-expression', 'local c = true\nprint(if c then 1 else 2)', 'if-expression'],
  ['generalized-iteration', 'local t = { 1 }\nfor k, v in t do print(k, v) end', 'generalized-iteration'],
  ['nested-generalized-iteration', 'local t = { 1 }\nif true then\n  for k, v in t do print(k, v) end\nend', 'generalized-iteration'],
];

/** Syntax errors that must be reported with a helpful message and a line. */
const ERROR_PROBES = [
  ['unknown attribute', '@bogus\nlocal x = 1\n', /unknown attribute '@bogus'/, 1],
  ['malformed interpolation', 'local a = 1\nlocal s = `{{\n', /unexpected symbol/, 2],
  ['missing annotation type', 'local x: = 1\n', /unexpected symbol/, 1],
  ['lua 5.2 goto', 'do goto done end\n::done::\n', /Lua 5\.2 syntax/, 1],
  ['table type typo', 'type T = { a = number }\n', /'\}' expected near '='/, 1],
  ['unfinished string', "local s = 'oops\n", /unfinished string/, 1],
  ['plain lua syntax error', 'local = 1\n', /<name> expected near '='/, 1],
];

/** Runtime globals a Roblox/Luau program may reference; they must survive. */
const RUNTIME_PROBE = [
  'local seen = {}',
  'local function roblox_apis(): any',
  "  local Players = game:GetService('Players')",
  "  local part = Instance.new('Part')",
  '  task.wait(0)',
  '  workspace.Part.Anchored = true',
  '  return Players, part',
  'end',
  'local function record(name: string, value: any)',
  "  seen[#seen + 1] = name .. '=' .. type(value)",
  'end',
  "record('game', game)",
  "record('workspace', workspace)",
  "record('Instance', Instance)",
  "record('task', task)",
  "record('typeof', typeof)",
  "print(table.concat(seen, ' '))",
  'return roblox_apis',
].join('\n');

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

function report(label, ok, detail) {
  process.stdout.write(`  ${ok ? '[ok]  ' : '[FAIL]'} ${label}${detail ? ` - ${detail}` : ''}\n`);
  if (!ok) failures.push({ what: label, detail });
  return ok;
}

function hashFile(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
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

/* ------------------------------- detection ------------------------------- */

async function checkDetection() {
  process.stdout.write('detection\n');

  for (const [name, source] of UNIVERSAL_PROBES) {
    let result;
    try {
      result = detect(source, { filename: `${name}.lua` });
    } catch (err) {
      fail(`detect universal ${name}`, err.message);
      continue;
    }
    const ok = result.dialect === 'universal'
      && result.language === 'Universal (Lua/Luau)'
      && result.compatible.length === 2
      && result.compatible.includes('Lua 5.1')
      && result.compatible.includes('Luau');
    report(`universal source: ${name}`, ok, `${result.language} [${result.compatible.join(', ')}]`);
  }

  for (const [name, source] of LUA_PROBES) {
    let result;
    try {
      result = detect(source, { filename: `${name}.lua` });
    } catch (err) {
      fail(`detect lua ${name}`, err.message);
      continue;
    }
    const ok = result.dialect === 'lua' && result.language === 'Lua 5.1'
      && result.compatible.length === 1 && result.compatible[0] === 'Lua 5.1';
    report(`lua-only runtime: ${name}`, ok, `${result.language} [${result.compatible.join(', ')}]`);
  }

  for (const [name, source] of ROBLOX_PROBES) {
    let result;
    try {
      result = detect(source, { filename: `${name}.lua` });
    } catch (err) {
      fail(`detect roblox ${name}`, err.message);
      continue;
    }
    const ok = result.dialect === 'luau' && result.language === 'Luau'
      && result.runtime.length > 0;
    report(`roblox runtime is not universal: ${name}`, ok, `${result.language} runtime=[${result.runtime.join(', ')}]`);
  }

  for (const [name, source, tag] of LUAU_PROBES) {
    let result;
    try {
      result = detect(source, { filename: `${name}.lua` });
    } catch (err) {
      fail(`detect ${name}`, err.message);
      continue;
    }
    const tags = result.features.map((f) => f.feature);
    const ok = result.dialect === 'luau' && result.language === 'Luau' && tags.indexOf(tag) !== -1;
    report(
      `luau feature detected: ${name}`,
      ok,
      ok ? tag : `${result.language} [${tags.join(', ')}] (wanted ${tag})`,
    );
  }

  // The same text must be classified the same way under either extension.
  const sampleSource = fs.readFileSync(SAMPLE, 'latin1');
  const asLuau = detect(sampleSource, { filename: 'sample.luau' });
  const asLua = detect(sampleSource, { filename: 'sample.lua' });
  report(
    'detection ignores the file extension',
    asLuau.dialect === 'luau' && asLua.dialect === 'luau',
    `${asLuau.language} / ${asLua.language}`,
  );

  const names = asLuau.features.map((f) => f.feature);
  const required = [
    'type-annotation', 'type-cast', 'compound-assignment', 'continue',
    'string-interpolation', 'if-expression', 'generalized-iteration',
    'type-alias', 'exported-type', 'attribute', 'const-binding', 'floor-division',
  ];
  const missing = required.filter((f) => names.indexOf(f) === -1);
  report('sample.luau features reported', missing.length === 0, missing.length ? `missing ${missing.join(', ')}` : `${names.length} features`);

  const runtimeWanted = ['game', 'workspace', 'Instance', 'task'];
  const runtimeMissing = runtimeWanted.filter((g) => asLuau.runtime.indexOf(g) === -1);
  report('sample.luau runtime globals reported', runtimeMissing.length === 0, runtimeMissing.length ? `missing ${runtimeMissing.join(', ')}` : `${asLuau.runtime.length} names`);

  // The public async entry point returns the same labels as the engine.
  const asyncResult = await detectLanguage('print("async")');
  report('detectLanguage exposes the universal label',
    asyncResult.language === 'Universal (Lua/Luau)'
      && asyncResult.dialect === 'universal'
      && asyncResult.compatible.length === 2,
    `${asyncResult.language} [${asyncResult.compatible.join(', ')}]`);

  // Mixed Lua-only and Luau-only runtime requirements are ambiguous.
  let ambiguous = null;
  try {
    detect('local f = io.open("x")\nprint(game)', { filename: 'mixed.lua' });
  } catch (err) {
    ambiguous = err;
  }
  report('mixed target runtimes produce a diagnostic',
    !!ambiguous && ambiguous.code === 'ERR_AMBIGUOUS_LANGUAGE'
    && /Ambiguous language/.test(ambiguous.message),
    ambiguous ? ambiguous.message : 'no error');

  // `loadstring` is also provided by Roblox, so it must not turn a normal
  // Roblox script into an ambiguity between two targets.
  const robloxLoadstring = [
    'local f = loadstring("return 1")',
    'local part = Instance.new("Part")',
    'part.Color = Color3.new(1, 0, 0)',
    'print(f(), game, typeof(part), Enum, task)',
  ].join('\n');
  let withLoadstring = null;
  let loadstringError = null;
  try {
    withLoadstring = detect(robloxLoadstring, { filename: 'crys.txt' });
  } catch (err) {
    loadstringError = err;
  }
  report('loadstring next to Roblox runtime stays Luau',
    !!withLoadstring && withLoadstring.dialect === 'luau'
    && withLoadstring.language === 'Luau',
    withLoadstring ? `${withLoadstring.language} runtime=[${withLoadstring.runtime.join(', ')}]` : loadstringError.message);

  return sampleSource;
}

/* ------------------------------- transpiler ------------------------------ */

function checkTranspile(interpreter, source) {
  process.stdout.write('transpile\n');

  const detection = detect(source, { filename: 'sample.luau' });
  const transpiler = new Transpiler({ filename: 'sample.luau' });
  const result = transpiler.transpile(detection.ast);

  const lines = result.source.split('\n').length - 1;
  report('transpiler produced source', typeof result.source === 'string' && result.source.length > 0, `${result.source.length} bytes, ${lines} lines`);
  report('transpiled output stays readable', lines > 100, `${lines} lines`);
  const leftovers = ['::', '->', '`', '//'].filter((token) => result.source.indexOf(token) !== -1);
  report('no luau syntax left in the transpiled source', leftovers.length === 0, leftovers.length ? `still present: ${leftovers.join(' ')}` : 'checked :: -> ` //');

  // Re-parsing with the strict Lua 5.1 dialect is the real proof that no Luau
  // only syntax survived the lowering.
  try {
    parse(result.source, { filename: 'sample.luau.lua', dialect: 'lua' });
    report('transpiled output parses as Lua 5.1', true);
  } catch (err) {
    report('transpiled output parses as Lua 5.1', false, err.message);
  }

  const reDetect = detect(result.source, { filename: 'transpiled.lua' });
  report(
    'transpiled output needs no luau syntax features',
    reDetect.dialect === 'luau' && reDetect.features.length === 0
      && reDetect.runtime.length > 0,
    `${reDetect.language} [${reDetect.features.map((f) => f.feature).join(', ')}] runtime=[${reDetect.runtime.join(', ')}]`,
  );

  const lowered = Object.keys(result.counts);
  const expectedLowered = ['compound assignment', 'continue', 'generalized iteration', 'if expression', 'string interpolation', 'floor division', 'type cast'];
  const notLowered = expectedLowered.filter((k) => lowered.indexOf(k) === -1);
  report('every runtime construct was lowered', notLowered.length === 0, notLowered.length ? `missing ${notLowered.join(', ')}` : lowered.join(', '));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studfuscator-luau-'));
  const file = path.join(tmp, 'sample.luau.lua');
  fs.writeFileSync(file, result.source, 'latin1');

  const reference = run(interpreter.name, [file]);
  if (reference.error || reference.status !== 0) {
    fail('transpiled sample runs', `${reference.status}: ${(reference.stderr || '').split('\n')[0]}`);
    fs.rmSync(tmp, { recursive: true, force: true });
    return null;
  }

  const summary = /sections: (\d+), checks: (\d+), failures: (\d+)/.exec(reference.stdout);
  if (!summary) {
    fail('transpiled self checks', 'no "sections: N, checks: M, failures: F" line in the output');
  } else if (summary[3] !== '0') {
    fail('transpiled self checks', `${summary[3]} checks failed`);
  } else {
    report('transpiled self checks', true, `${summary[1]} sections, ${summary[2]} checks, 0 failures`);
  }

  const second = run(interpreter.name, [file]);
  report('transpiled sample is deterministic', second.stdout === reference.stdout && second.status === reference.status);

  return { reference, tmp, file, source: result.source };
}

/* --------------------------------- builds -------------------------------- */

function checkBuilds(interpreter, source, reference) {
  process.stdout.write('obfuscated builds\n');

  const outputs = [];
  let built = 0;

  for (const seed of SEEDS) {
    let build;
    try {
      build = obfuscate(source, { seed, name: 'sample.luau' });
    } catch (err) {
      fail(`build seed ${seed}`, err.message);
      continue;
    }
    built++;
    outputs.push(build.lua);

    report(`seed ${seed}: reported language`,
      build.stats.language === 'Luau' && build.stats.dialect === 'luau',
      `${build.stats.language} / ${build.stats.dialect}`);
    report(
      `seed ${seed}: lowered constructs recorded`,
      Boolean(build.stats.luau) && Object.keys(build.stats.luau.lowered).length > 0,
      build.stats.luau ? `${build.stats.source} -> ${build.stats.minified} bytes` : 'no luau stats',
    );

    const body = build.lua.replace(/\n$/, '');
    const lines = body.split('\n');
    report(
      `seed ${seed}: watermark line then one code line`,
      lines.length === 2 && lines[0] === `-- ${WATERMARK}`
        && lines[1].length > 0 && build.stats.lines === 2,
      `${lines.length} line(s), ${body.length} bytes`,
    );
    if (build.lua.length < 2000) fail(`seed ${seed} size`, `only ${build.lua.length} bytes`);

    const file = path.join(reference.tmp, `build-${seed}.lua`);
    fs.writeFileSync(file, build.lua, 'latin1');

    const check = run(interpreter.name, ['-e', `assert(loadfile(${JSON.stringify(file)}))`]);
    report(`seed ${seed}: valid Lua chunk`, check.status === 0 && !check.error, check.status === 0 ? `${build.lua.length} bytes` : check.stderr);

    const result = run(interpreter.name, [file]);
    const same = result.stdout === reference.reference.stdout &&
      result.stderr === reference.reference.stderr &&
      result.status === reference.reference.status;
    report(`seed ${seed}: output matches transpiled reference`, same, same ? undefined : mismatch(result, reference.reference));
  }

  if (outputs.length > 1) {
    const unique = new Set(outputs);
    report('builds are independent', unique.size === outputs.length, `${unique.size} distinct builds`);
  }

  report('builds ran', built === SEEDS.length, `${built} of ${SEEDS.length} seeds`);
}

/* --------------------------- runtime references -------------------------- */

function checkRuntimeReferences(interpreter, reference) {
  process.stdout.write('runtime globals\n');

  const detection = detect(RUNTIME_PROBE, { filename: 'runtime.luau' });
  const found = detection.runtime;
  const wanted = ['game', 'workspace', 'Instance', 'task', 'typeof'];
  const missing = wanted.filter((g) => found.indexOf(g) === -1);
  report('runtime globals detected', missing.length === 0, missing.length ? `missing ${missing.join(', ')}` : found.join(', '));

  const transpiler = new Transpiler({ filename: 'runtime.luau' });
  const transpiled = transpiler.transpile(detection.ast).source;
  for (const globalName of wanted) {
    report(`global reference preserved: ${globalName}`, new RegExp(`(?<![\\w.:])${globalName}(?![\\w])`).test(transpiled));
  }
  for (const call of ['game:GetService(', 'Instance.new(', 'task.wait(']) {
    report(`api call preserved: ${call}`, transpiled.indexOf(call) !== -1);
  }
  report(
    'no runtime helper was invented for the probe',
    Object.keys(transpiler.counts).length === 0,
    `lowerings: ${Object.keys(transpiler.counts).join(', ') || 'none'}`,
  );

  const file = path.join(reference.tmp, 'runtime.luau.lua');
  fs.writeFileSync(file, transpiled, 'latin1');
  const direct = run(interpreter.name, [file]);
  report('runtime probe runs without luau', direct.status === 0 && /game=nil/.test(direct.stdout || ''), (direct.stdout || '').trim() || direct.stderr);

  const build = obfuscate(RUNTIME_PROBE, { seed: 5, name: 'runtime.luau' });
  const obfuscated = path.join(reference.tmp, 'runtime.obf.lua');
  fs.writeFileSync(obfuscated, build.lua, 'latin1');
  const result = run(interpreter.name, [obfuscated]);
  report('obfuscated runtime probe matches', result.stdout === direct.stdout && result.status === 0, mismatch(result, direct));
}

/* --------------------------------- errors -------------------------------- */

function checkErrors() {
  process.stdout.write('expected errors\n');

  for (const [name, source, pattern, line] of ERROR_PROBES) {
    let error = null;
    try {
      obfuscate(source, { seed: 1, name: 'error.luau' });
    } catch (err) {
      error = err;
    }
    if (!error) {
      report(`rejects ${name}`, false, 'no error was raised');
      continue;
    }
    const ok = pattern.test(error.message) && (!error.loc || error.loc.line === line);
    report(`rejects ${name}`, ok, error.message);
  }

  // A failing build must not leave a half written `obfuscated.lua` behind.
  const out = path.join(ROOT, OUTPUT_NAME);
  const before = fs.existsSync(out) ? hashFile(out) : null;
  try {
    obfuscate('local x: = 1\n', { seed: 1, name: 'broken.luau' });
  } catch (err) {
    /* expected */
  }
  const after = fs.existsSync(out) ? hashFile(out) : null;
  report('failed build does not touch obfuscated.lua', before === after, before === after ? undefined : 'the output file changed');
}

/* ----------------------------------- cli --------------------------------- */

function checkCli(interpreter, reference) {
  process.stdout.write('command line\n');

  const out = path.join(ROOT, OUTPUT_NAME);
  // invoked exactly the way the CLI is documented: a relative input path
  const cli = spawnSync(process.execPath, [path.join(ROOT, 'cli.js'), path.basename(SAMPLE)], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 300000,
  });

  if (cli.status !== 0) {
    fail('cli run', `${cli.status}: ${(cli.stderr || cli.stdout || '').split('\n').slice(0, 3).join(' ')}`);
    return;
  }

  const lines = cli.stdout.split('\n').map((l) => l.trim());
  const steps = [
    'Reading sample.luau',
    'Detecting source language...',
    'Detected: Luau',
    'Luau features:',
    'Parsing Luau source',
    'Transpiling Luau to Lua 5.1',
    'Lowered constructs:',
    'Minifying source',
    'Compiling custom bytecode',
    'Encrypting constants',
    'Randomizing VM instructions',
    'Sharding instructions',
    'Flattening control flow',
    'Generating protected VM',
    'Applying integrity checks',
    'Writing obfuscated.lua',
  ];
  let cursor = -1;
  let ordered = true;
  let missing = null;
  for (const step of steps) {
    const index = lines.findIndex((l, i) => i > cursor && l.indexOf(step) !== -1);
    if (index === -1) {
      ordered = false;
      missing = step;
      break;
    }
    cursor = index;
  }
  report('cli log order', ordered, ordered ? `${steps.length} steps` : `"${missing}" is missing or out of order`);

  report('cli warns about luau runtime apis', lines.some((l) => l.startsWith('[!] Runtime APIs referenced:')), 'game, Instance, task, workspace');
  report('cli prints the absolute output path', cli.stdout.includes(`[SUCCESS] Output: ${out}`), out);

  if (fs.existsSync(out)) {
    const cliRun = run(interpreter.name, [out]);
    report(
      'cli build matches transpiled reference',
      cliRun.stdout === reference.reference.stdout && cliRun.status === 0,
      mismatch(cliRun, reference.reference),
    );
  } else {
    fail('cli build', 'obfuscated.lua was not written');
  }

  // Universal source stays on the direct Lua path and is labelled as such.
  const log = [];
  const universalSource = 'local total = 0\nfor i = 1, 3 do total = total + i end\nprint(total)\n';
  const universalBuild = obfuscate(universalSource, { seed: 7, name: 'plain.lua', log: (line) => log.push(line) });
  report('universal source reports the universal label',
    universalBuild.stats.language === 'Universal (Lua/Luau)'
    && universalBuild.stats.dialect === 'universal'
    && log.includes('Detected: Universal (Lua/Luau)'),
    universalBuild.stats.language);
  report('universal source is processed directly', log.includes('Processing source'), log.filter((l) => l.startsWith('Processing') || l.startsWith('Parsing')).join('; '));
  report('universal source is never transpiled', !log.some((l) => l.indexOf('Transpiling') !== -1));

  // Lua-only runtime source keeps the Lua 5.1 label and direct parse path.
  const luaLog = [];
  const luaBuild = obfuscate('local f = io.open("x")\nprint(f)', { seed: 7, name: 'luaonly.lua', log: (line) => luaLog.push(line) });
  report('lua-only source reports Lua 5.1',
    luaBuild.stats.language === 'Lua 5.1' && luaBuild.stats.dialect === 'lua'
    && luaLog.includes('Detected: Lua 5.1'),
    luaBuild.stats.language);
  report('lua-only source parses directly', luaLog.includes('Parsing Lua source'), luaLog.filter((l) => l.startsWith('Parsing')).join('; '));
}

/* ---------------------------------- main --------------------------------- */

async function main() {
  const interpreter = findInterpreter();
  if (!interpreter) {
    process.stdout.write('luau: no Lua interpreter found, skipping\n');
    return 0;
  }

  process.stdout.write(`sample.luau acceptance workflow (${interpreter.version})\n`);

  if (!fs.existsSync(SAMPLE)) {
    fail('sample.luau present', 'sample.luau is missing from the project root');
    return 1;
  }

  const before = hashFile(SAMPLE);
  const source = await checkDetection();
  const reference = checkTranspile(interpreter, source || fs.readFileSync(SAMPLE, 'latin1'));

  if (reference) {
    checkBuilds(interpreter, fs.readFileSync(SAMPLE, 'latin1'), reference);
    checkRuntimeReferences(interpreter, reference);
  }

  checkErrors();
  checkCli(interpreter, reference || { reference: { stdout: '', stderr: '', status: 1 } });

  const after = hashFile(SAMPLE);
  report('sample.luau unchanged', after === before, before === after ? before.slice(0, 16) : `${before.slice(0, 16)} -> ${after.slice(0, 16)}`);

  if (reference) fs.rmSync(reference.tmp, { recursive: true, force: true });

  if (failures.length === 0) {
    process.stdout.write(`luau: all checks passed (${SEEDS.length} builds of ${SEEDS.length} seeds)\n`);
    return 0;
  }
  process.stdout.write(`luau: ${failures.length} check(s) failed\n`);
  return 1;
}

if (require.main === module) main().then((code) => process.exit(code));

module.exports = { main };
