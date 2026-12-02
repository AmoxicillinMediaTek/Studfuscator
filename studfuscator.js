#!/usr/bin/env node
'use strict';

/**
 * Studfuscator - Lua source protector.
 *
 *   node studfuscator.js sample.lua
 *
 * Reads a Lua 5.1 source file, minifies it syntactically, compiles it to a
 * custom register bytecode, applies every protection pass and writes the
 * protected program to `obfuscated.lua` next to this script.  There is nothing
 * to configure: the single command above always runs the full pipeline.
 */

const fs = require('fs');
const path = require('path');

const { parse } = require('./src/parser');
const { minify } = require('./src/minifier');
const { compile } = require('./src/compiler');
const { processMacros } = require('./src/macro-processor');
const { Rng, NameGen } = require('./src/utils');
const randomizer = require('./src/instruction-randomizer');
const controlFlow = require('./src/control-flow');
const constantEncryption = require('./src/constant-encryption');
const sharding = require('./src/instruction-sharding');
const vmGenerator = require('./src/vm-generator');

const OUTPUT_NAME = 'obfuscated.lua';
const OUTPUT_PATH = path.join(__dirname, OUTPUT_NAME);

const BANNER = [
  '  _____ _             _  __           _           _',
  ' / ____| |           | |/ _|         | |         | |',
  '| (___ | |_ _   _  __| | |_ _   _ ___| |_ ___  __| |',
  ' \\___ \\| __| | | |/ _` |  _| | | / __| __/ _ \\/ _` |',
  ' ____) | |_| |_| | (_| | | | |_| \\__ \\ ||  __/ (_| |',
  '|_____/ \\__|\\__,_|\\__,_|_|  \\__,_|___/\\__\\___|\\__,_|',
].join('\n');

/**
 * Run the whole pipeline over `source` and return the protected Lua program.
 *
 * Order of the passes is the order reported to the CLI:
 *   parse -> minify -> compile -> encrypt -> randomize -> shard
 *         -> flatten -> generate (which applies the integrity checks).
 *
 * @param {string} source Lua 5.1 source text
 * @param {object} [options] { name, log, seed }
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
  const text = packed.source;
  const output = text.endsWith('\n') ? text : `${text}\n`;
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
  const name = opts.name || 'input.lua';
  const seed = opts.seed !== undefined
    ? opts.seed
    : (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  const rng = new Rng(seed);

  log('Parsing Lua source');
  parse(source, { filename: name });

  log('Minifying source');
  const minified = minify(source, { name });

  log('Compiling custom bytecode');
  const names = new NameGen(rng);
  const chunk = parse(minified.source, { filename: name });
  const program = compile(processMacros(chunk, { rng, names, filename: name }), { filename: name });
  const protos = program.protos;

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
      source: minified.before,
      minified: minified.after,
      protos: protos.length,
      constants: consts.count,
      instructions: protos.reduce((a, p) => a + p.code.length, 0),
      chunks: shards.shardCount,
      bytes: Buffer.byteLength(packed.lua, 'latin1'),
      lines: packed.lines,
      packed: { before: packed.before, after: packed.after, fallback: packed.fallback },
    },
  };
}

/** CLI entry point: `node studfuscator.js sample.lua`. */
function main(argv) {
  const out = process.stdout;
  const args = argv.slice(2);

  out.write(BANNER + '\n\n\n');
  out.write('                 STUDfuscator\n\n\n');

  if (args.length < 1) {
    out.write('[!] Usage: node studfuscator.js <input.lua>\n');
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

module.exports = { obfuscate, compactOutput, main, OUTPUT_NAME, OUTPUT_PATH, BANNER };

if (require.main === module) main(process.argv);
