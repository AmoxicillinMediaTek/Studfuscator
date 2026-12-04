#!/usr/bin/env node
'use strict';

/**
 * Studfuscator - Lua source protector.
 *
 *   node cli.js sample.lua
 *
 * Reads a Lua 5.1 or Luau source file, minifies it syntactically, compiles it
 * to a custom register bytecode, applies every protection pass and writes the
 * protected program to `obfuscated.lua` next to this script.  The dialect is
 * detected from the source itself; Luau is first translated to Lua 5.1 and
 * then follows the identical pipeline.  There is nothing to configure: the
 * single command above always runs the full pipeline.
 */

const fs = require('fs');
const path = require('path');

const { parse } = require('./src/parser');
const { detect } = require('./src/language-detector');
const { Transpiler } = require('./src/luau-transpiler');
const { minify } = require('./src/minifier');
const { compile } = require('./src/compiler');
const { processMacros } = require('./src/macro-processor');
const bytecodeOptimize = require('./src/bytecode-optimize');
const { Rng, NameGen } = require('./src/utils');
const randomizer = require('./src/instruction-randomizer');
const controlFlow = require('./src/control-flow');
const constantEncryption = require('./src/constant-encryption');
const sharding = require('./src/instruction-sharding');
const vmGenerator = require('./src/vm-generator');

const OUTPUT_NAME = 'obfuscated.lua';
const OUTPUT_PATH = path.join(__dirname, OUTPUT_NAME);

// Stamped onto every protected build after the pipeline has run, so it survives
// the final minification pass (comments in the generated source are stripped).
const WATERMARK = '[{studfuscator | .gg/KKDyJPCvXz}]';

const BANNER = [
  '  _____ _             _  __           _           _',
  ' / ____| |           | |/ _|         | |         | |',
  '| (___ | |_ _   _  __| | |_ _   _ ___| |_ ___  __| |',
  ' \\___ \\| __| | | |/ _` |  _| | | / __| __/ _ \\/ _` |',
  ' ____) | |_| |_| | (_| | | | |_| \\__ \\ ||  __/ (_| |',
  '|_____/ \\__|\\__,_|\\__,_|_|  \\__,_|___/\\__\\___|\\__,_|',
].join('\n');

/** `[{feature, count}]` -> `"type-annotation x5, continue x2"`. */
function summarize(features) {
  return features
    .filter((f) => f && f.count > 0)
    .sort((a, b) => b.count - a.count || String(a.feature).localeCompare(String(b.feature)))
    .map((f) => `${f.feature} x${f.count}`)
    .join(', ');
}

/** `{if expression: 2}` -> `"if expression x2"`. */
function summarizeCounts(counts) {
  return Object.keys(counts)
    .sort((a, b) => counts[b] - counts[a] || a.localeCompare(b))
    .map((key) => `${key} x${counts[key]}`)
    .join(', ');
}

/**
 * Run the whole pipeline over `source` and return the protected Lua program.
 *
 * Order of the passes is the order reported to the CLI:
 *   detect -> [transpile] -> parse -> minify -> compile -> encrypt -> randomize
 *          -> shard -> flatten -> generate (which applies the integrity checks).
 *
 * @param {string} source Lua 5.1 or Luau source text
 * @param {object} [options] { name, log, warn, seed }
 * @returns {{lua: string, stats: object}}
 */
/**
 * Fold a protected program onto a single line.
 *
 * The generated Lua is handed to the same token based, self verifying minifier
 * that runs on the input: every comment, indent and line break disappears and
 * at most one space is written where two tokens would otherwise merge.  The
 * minifier proves the folded text keeps the exact token stream and syntax tree
 * of the generated program, so behaviour is unchanged.  Only newlines inside a
 * long string can survive, because those bytes are part of the string value.
 */
function compactOutput(lua, name) {
  const packed = minify(lua, { name: name || OUTPUT_NAME });
  // Stamp the watermark on its own line above the program.  It is written
  // after the minifier so it is not stripped like the comments in the
  // generated source, and a leading comment cannot change behaviour.
  const body = packed.source.replace(/\n+$/, '');
  const output = `-- ${WATERMARK}\n${body}\n`;
  return {
    lua: output,
    before: lua.length,
    after: output.length,
    lines: output.replace(/\n$/, '').split('\n').length,
    fallback: !!packed.fallback,
  };
}

function obfuscate(source, options) {
  const opts = options || {};
  const log = opts.log || (() => {});
  const warn = opts.warn || (() => {});
  const name = opts.name || 'input.lua';
  const seed = opts.seed !== undefined
    ? opts.seed
    : (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  const rng = new Rng(seed);

  // The dialect comes from the source text, not from the file extension: a
  // `.luau` file that only uses plain Lua is Universal, and a `.lua` file
  // containing Luau syntax is Luau.
  log('Detecting source language...');
  const detection = detect(source, { filename: name });
  const dialect = detection.dialect;
  log(`Detected: ${detection.language}`);

  let luaSource = source;
  let transpile = null;
  if (dialect === 'luau') {
    if (detection.runtime.length) {
      warn(`Runtime APIs referenced: ${detection.runtime.join(', ')}`);
    }
    if (detection.features.length) {
      log(`Luau features: ${summarize(detection.features)}`);
    }
    log('Parsing Luau source');
    log('Transpiling Luau to Lua 5.1');
    transpile = new Transpiler({ filename: name }).transpile(detection.ast);
    luaSource = transpile.source;
    if (Object.keys(transpile.counts).length) {
      log(`Lowered constructs: ${summarizeCounts(transpile.counts)}`);
    }
  } else {
    if (detection.runtime.length) {
      warn(`Runtime APIs referenced: ${detection.runtime.join(', ')}`);
    }
    log(dialect === 'universal' ? 'Processing source' : 'Parsing Lua source');
    parse(source, { filename: name });
  }

  log('Minifying source');
  const minified = minify(luaSource, { name });

  log('Compiling custom bytecode');
  const names = new NameGen(rng);
  const chunk = parse(minified.source, { filename: name });
  const program = compile(processMacros(chunk, { rng, names, filename: name }), { filename: name });
  const protos = program.protos;

  // Remove per-local box allocations where no closure captures the local.
  bytecodeOptimize.optimize(protos);

  log('Encrypting constants');
  const consts = constantEncryption.encrypt(program.pool, protos, rng);

  log('Randomizing VM instructions');
  const plan = randomizer.prepare(rng);
  randomizer.padCode(protos, rng);
  randomizer.fillJunk(protos, rng);
  randomizer.validateOperands(protos);

  log('Sharding instructions');
  const geometry = sharding.planShards(protos, rng);

  log('Flattening control flow');
  controlFlow.flatten(protos, rng);

  log('Generating protected VM');
  const shards = sharding.cutShards(protos, plan, geometry);
  const vm = vmGenerator.generate({ consts, shards, plan }, rng, { log });

  // The protected program is emitted as a single line, so the shape of the
  // generated code cannot be read off the file either.
  const packed = compactOutput(vm.lua, name);

  return {
    lua: packed.lua,
    stats: {
      language: detection.language,
      dialect,
      compatible: detection.compatible,
      original: Buffer.byteLength(source, 'latin1'),
      source: minified.before,
      minified: minified.after,
      protos: protos.length,
      constants: consts.count,
      instructions: protos.reduce((a, p) => a + p.code.length, 0),
      chunks: shards.shardCount,
      bytes: Buffer.byteLength(packed.lua, 'latin1'),
      lines: packed.lines,
      packed: { before: packed.before, after: packed.after, fallback: packed.fallback },
      luau: dialect === 'luau'
        ? { features: detection.features, lowered: transpile.counts, runtime: detection.runtime }
        : null,
    },
  };
}

/** CLI entry point: `node cli.js sample.lua`. */
function main(argv) {
  const out = process.stdout;
  const args = argv.slice(2);

  out.write(BANNER + '\n\n\n');
  out.write('                 STUDfuscator\n\n\n');

  if (args.length < 1) {
    out.write('[!] Usage: node cli.js <input.lua>\n');
    process.exitCode = 1;
    return;
  }

  const input = args[0];
  out.write(`[+] Reading ${input}\n`);

  let source;
  try {
    source = fs.readFileSync(input, 'latin1');
  } catch (err) {
    out.write(`[!] Cannot read ${input}\n`);
    process.exitCode = 1;
    return;
  }

  if (path.resolve(input) === OUTPUT_PATH) {
    out.write(`[!] Refusing to overwrite the input file ${OUTPUT_NAME}\n`);
    process.exitCode = 1;
    return;
  }

  let result;
  try {
    result = obfuscate(source, {
      name: input,
      log: (line) => out.write(`[+] ${line}\n`),
      warn: (line) => out.write(`[!] ${line}\n`),
    });
  } catch (err) {
    out.write(`[!] ${err && err.message ? err.message : err}\n`);
    process.exitCode = 1;
    return;
  }

  out.write(`[+] Writing ${OUTPUT_NAME}\n`);
  try {
    fs.writeFileSync(OUTPUT_PATH, result.lua, 'latin1');
  } catch (err) {
    out.write(`[!] Cannot write ${OUTPUT_NAME}\n`);
    process.exitCode = 1;
    return;
  }

  out.write(`\n[SUCCESS] Output: ${OUTPUT_PATH}\n`);
}

module.exports = { obfuscate, compactOutput, main, summarize, summarizeCounts, OUTPUT_NAME, OUTPUT_PATH, BANNER, WATERMARK };

if (require.main === module) main(process.argv);
