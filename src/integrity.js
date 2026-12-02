'use strict';

/**
 * Studfuscator - integrity sealing.
 *
 * A polynomial seal is computed over the *emitted representation* of the
 * program (every encoded instruction word, the whole cipher blob and the
 * whole constant metadata block).  The expected value is embedded in the VM,
 * which recomputes the seal at start-up and on a random cadence during
 * execution.  Any patching of the bytecode, the constants or the metadata
 * breaks the seal and the program refuses to run (a plain Lua error; nothing
 * destructive and nothing that touches unrelated processes).
 */

const SEAL_MOD = 16777213; // prime, < 2^24 so `h * 31 + v` stays exact
const SEAL_MUL = 31;

function step(h, v) {
  return (h * SEAL_MUL + v) % SEAL_MOD;
}

/** JS side of the seal; mirrors exactly what the emitted Lua does. */
function sealWith(seed, { protos, blob, meta }) {
  let h = seed % SEAL_MOD;
  for (const proto of protos) {
    for (const chunk of proto.chunks) {
      for (const w of chunk.words) h = step(h, w);
    }
  }
  for (let i = 0; i < blob.length; i++) h = step(h, blob[i]);
  for (let i = 0; i < meta.length; i++) h = step(h, meta[i]);
  return h;
}

/**
 * @param {object} spec field indices + identifier names supplied by the VM generator
 * @param {object} data { protos, blob, meta }
 * @returns {{seed:number, expected:number, lua:string}}
 */
function build(spec, data, rng) {
  const seed = rng.int(1, 900000);
  const expected = sealWith(seed, data);
  return { seed, expected, lua: emitLua(spec, seed) };
}

function emitLua(spec, seed) {
  const F = spec.F;
  const P = spec.P;
  const BL = spec.BL;
  const KM = spec.KM;
  return [
    `local function ${spec.SEAL}()`,
    `  local h = ${seed}`,
    `  for p = 1, #${P} do`,
    `    local co = ${P}[p]`,
    `    local sh, ck = co[${F.SH}], co[${F.CK}]`,
    `    for c = 1, #ck do`,
    `      local arr = sh[ck[c]]`,
    `      for i = 1, #arr do h = (h * ${SEAL_MUL} + arr[i]) % ${SEAL_MOD} end`,
    `    end`,
    `  end`,
    `  for i = 1, #${BL} do h = (h * ${SEAL_MUL} + ${spec.BYTE}(${BL}, i)) % ${SEAL_MOD} end`,
    `  for i = 1, #${KM} do h = (h * ${SEAL_MUL} + ${KM}[i]) % ${SEAL_MOD} end`,
    `  return h`,
    `end`,
  ].join('\n');
}

module.exports = { build, sealWith, SEAL_MOD, SEAL_MUL, emitLua };