'use strict';

/**
 * Studfuscator - constant encryption.
 *
 * Every constant of the program (strings and floating point numerals) is
 *
 *   * reordered into a freshly permuted constant table,
 *   * serialized into one packed, position dependent cipher stream with
 *     random padding between entries and a per entry key,
 *   * described by a metadata block that is itself hidden behind an affine
 *     map (offset / length / key / kind are unreadable in the output),
 *
 * and all constant references inside the instruction stream are rewritten to
 * the new physical slots.  The VM decrypts a constant lazily, the first time
 * it is used, and caches it.
 */

const { OPS } = require('./bytecode');
const { modInverse, coprimeBelow } = require('./utils');

const META_STRIDE = 4; // offset, length, key, kind

const KIND_STRING = 0;
const KIND_NUMBER = 1;

/** Exact textual form of a Lua numeral (round-trips through tonumber). */
function numberToSource(n) {
  if (Object.is(n, -0)) return '-0';
  if (!Number.isFinite(n)) {
    throw new Error('internal error: non finite numeral constant');
  }
  return String(n);
}

function payloadOf(constant) {
  if (constant.kind === 'string') {
    return { bytes: Buffer.from(constant.value), kind: KIND_STRING };
  }
  return { bytes: Buffer.from(numberToSource(constant.value), 'latin1'), kind: KIND_NUMBER };
}

function encodeMeta(mask, value) {
  const v = (((value % (1 << 24)) + (1 << 24)) % (1 << 24) + mask.add) % (1 << 24);
  return (v * mask.mul) % (1 << 24);
}

function encrypt(pool, protos, rng) {
  const list = pool.list;
  const count = list.length;

  // physical slot <- logical constant, freshly permuted per build
  const order = rng.shuffle(list.map((_, i) => i)); // order[p] = logical index (0-based)
  const physOf = new Array(count);
  for (let p = 0; p < count; p++) physOf[order[p]] = p + 1; // 1-based physical slot

  // rewrite every constant reference in the instruction stream
  for (const proto of protos) {
    for (const i of proto.code) {
      const roles = OPS[i.op].roles;
      const ops = [i.a, i.b, i.c, i.d];
      for (let k = 0; k < 4; k++) {
        if (roles[k] === 'K') {
          const logical = ops[k];
          if (logical < 1 || logical > count) {
            throw new Error(`internal error: constant reference ${logical} out of range`);
          }
          ops[k] = physOf[logical - 1];
        }
      }
      i.a = ops[0];
      i.b = ops[1];
      i.c = ops[2];
      i.d = ops[3];
    }
  }

  // build the cipher stream and its metadata
  const chunks = [];
  const meta = [];
  const mask = {
    mul: coprimeBelow(rng, 1 << 24) | 1,
  };
  mask.inv = modInverse(mask.mul, 1 << 24);
  mask.add = rng.int(0, (1 << 24) - 1);

  let total = 0;
  for (let p = 0; p < count; p++) {
    const constant = list[order[p]];
    const { bytes, kind } = payloadOf(constant);
    const key = rng.int(0, 255);
    const step = 1 + (key % 11);
    const pad = rng.int(0, 6);
    for (let i = 0; i < pad; i++) {
      chunks.push(Buffer.from([rng.int(0, 255)]));
      total++;
    }
    const off = total;
    const enc = Buffer.alloc(bytes.length);
    for (let i = 0; i < bytes.length; i++) {
      const v = (bytes[i] - (i + 1) * step - key) % 256;
      enc[i] = v < 0 ? v + 256 : v;
    }
    chunks.push(enc);
    total += enc.length;
    meta.push(encodeMeta(mask, off));
    meta.push(encodeMeta(mask, bytes.length));
    meta.push(encodeMeta(mask, key));
    meta.push(encodeMeta(mask, kind));
  }

  return {
    blob: Buffer.concat(chunks),
    meta,
    metaMask: mask,
    metaStride: META_STRIDE,
    count,
    kinds: { string: KIND_STRING, number: KIND_NUMBER },
    /// logical constant index (1-based compiler order) -> physical slot
    physOf,
  };
}

module.exports = { encrypt, numberToSource, META_STRIDE, KIND_STRING, KIND_NUMBER };