'use strict';

/**
 * Studfuscator - runtime checks.
 *
 * These guards run inside the generated VM:
 *
 *  * a start-up guard validating the dispatch table, the operand masks, the
 *    captured standard library functions and the integrity seal,
 *  * a redundant self-decoding probe: a small prefix of the instruction
 *    stream is decoded a second time (with its own copy of the mask
 *    parameters) and compared against a build-time expectation, so patching
 *    the masks or the stream is detected even if the seal is recomputed,
 *  * a deterministic audit cadence: every N virtual calls the seal is
 *    recomputed, so patching the program while it runs is caught,
 *  * a virtual call depth guard.
 *
 * All failure paths raise a plain Lua error; nothing destructive happens and
 * no unrelated process is touched.
 */

const PROBE_MOD = 1000003;
const PROBE_MUL = 17;

function probeStep(s, v) {
  return (s * PROBE_MUL + v) % PROBE_MOD;
}

/** JS mirror of the emitted probe. */
function probeValue(protos, masks, words, modMask) {
  const chunkWords = protos[0].chunks[0].words;
  let s = 1;
  const n = Math.min(chunkWords.length, words);
  for (let i = 0; i < n; i++) {
    const m = masks[(i % 5)];
    const enc = chunkWords[i];
    const v = (((enc * m.inv) % (1 << 24)) - m.add + (1 << 24)) % (1 << 24);
    s = probeStep(s, v);
  }
  return s;
}

function build(spec, ctx, rng) {
  const probeWords = Math.min(ctx.protos[0].chunks[0].words.length, 24);
  const probeExpected = probeValue(ctx.protos, ctx.masks, probeWords, rng);
  const trips = [rng.int(97, 211), rng.int(211, 601), rng.int(601, 1601)];
  const limit = 20000;
  return {
    probeWords,
    probeExpected,
    trips,
    limit,
    lua: emitLua(spec, { probeWords, probeExpected, trips, limit }),
  };
}

function emitLua(spec, info) {
  const F = spec.F;
  const P = spec.P;
  const HD = spec.HD;
  const MK = spec.MK;
  const M = 1 << 24;
  const L = [];

  L.push(`local function ${spec.PROBE}()`);
  L.push(`  local co = ${P}[1]`);
  L.push(`  local arr = co[${F.SH}][co[${F.CK}][1]]`);
  L.push(`  local s = 1`);
  L.push(`  local lim = ${info.probeWords}`);
  L.push(`  if #arr < lim then lim = #arr end`);
  L.push(`  for i = 1, lim do`);
  L.push(`    local m = ${MK}[(i - 1) % 5 + 1]`);
  L.push(`    s = (s * ${PROBE_MUL} + (((arr[i] * m[2]) % ${M} - m[3]) % ${M})) % ${PROBE_MOD}`);
  L.push(`  end`);
  L.push(`  return s`);
  L.push(`end`);

  L.push(`local function ${spec.FAIL}()`);
  L.push(`  error(${spec.ERR}, 0)`);
  L.push(`end`);

  L.push(`local function ${spec.GUARD}()`);
  L.push(`  if ${spec.SEAL}() ~= ${spec.EXPECTED} then ${spec.FAIL}() end`);
  if (spec.MAKERS) {
    // The interpreter is compiled to basic blocks, so the dispatch surface is
    // the maker table: one maker per prototype, each of which must be a
    // function.  This replaces the old per-opcode table walk.
    L.push(`  local c = 0`);
    L.push(`  for k in ${spec.PAIRS}(${spec.MAKERS}) do c = c + 1 end`);
    L.push(`  if c ~= ${spec.NP} then ${spec.FAIL}() end`);
    L.push(`  for i = 1, #${P} do if ${spec.TYPE}(${spec.MAKERS}[${P}[i]]) ~= 'function' then ${spec.FAIL}() end end`);
  } else if (spec.OPMAP) {
    L.push(`  local c = 0`);
    L.push(`  for k in ${spec.PAIRS}(${HD}) do c = c + 1 end`);
    L.push(`  if c ~= ${spec.NOPS} then ${spec.FAIL}() end`);
    L.push(`  for i = 1, #${spec.OPMAP} do if ${HD}[${spec.OPMAP}[i]] == nil or ${HD}[${spec.OPMAP}[i]] ~= ${spec.HDREF}[${spec.OPMAP}[i]] then ${spec.FAIL}() end end`);
  }
  L.push(`  if #${P} ~= ${spec.NP} then ${spec.FAIL}() end`);
  L.push(`  if ${spec.PROBE}() ~= ${info.probeExpected} then ${spec.FAIL}() end`);
  for (let i = 0; i < 5; i++) {
    L.push(`  do local m = ${MK}[${i + 1}]`);
    L.push(`    if (m[1] * m[2]) % ${M} ~= 1 then ${spec.FAIL}() end`);
    L.push(`    if m[1] < 1 or m[3] < 0 or m[3] >= ${M} then ${spec.FAIL}() end end`);
  }
  L.push(`  if ${spec.TYPE}(${spec.TONUMBER}) ~= 'function' then ${spec.FAIL}() end`);
  L.push(`  if ${spec.TYPE}(${spec.BYTE}) ~= 'function' then ${spec.FAIL}() end`);
  L.push(`  if ${spec.TYPE}(${spec.CONCAT}) ~= 'function' then ${spec.FAIL}() end`);
  L.push(`  if ${spec.TYPE}(${spec.FLOOR}) ~= 'function' then ${spec.FAIL}() end`);
  L.push(`  return true`);
  L.push(`end`);

  // audit cadence, called only when the inlined counter crosses a threshold
  const tripsConst = info.trips.join(', ');
  L.push(`local ${spec.TRIPS} = { ${tripsConst} }`);
  L.push(`local function ${spec.AUDIT}()`);
  L.push(`  ${spec.CALLS} = 0`);
  L.push(`  ${spec.TRIPIDX} = ${spec.TRIPIDX} + 1`);
  L.push(`  if ${spec.TRIPIDX} > #${spec.TRIPS} then ${spec.TRIPIDX} = 1 end`);
  L.push(`  if ${spec.SEAL}() ~= ${spec.EXPECTED} then ${spec.FAIL}() end`);
  L.push(`  return ${spec.CALLS}`);
  L.push(`end`);

  L.push(`local function ${spec.DEPTHCHECK}(d)`);
  L.push(`  if d > ${info.limit} then ${spec.FAIL}() end`);
  L.push(`  return d`);
  L.push(`end`);

  return L.join('\n');
}

module.exports = { build, emitLua, probeValue, PROBE_MOD, PROBE_MUL };
