'use strict';

/**
 * Studfuscator - instruction randomizer.
 *
 * This pass destroys the static identity of the instruction stream:
 *
 *  1. Every opcode gets a fresh, non-sequential numeric id per build.
 *  2. The four logical operands are physically permuted inside the encoded
 *     instruction word, so a given opcode never stores its operands in the
 *     same slots across builds.
 *  3. Every operand is hidden behind a per-slot affine map modulo 2^24
 *     (`enc = (v + add) * mul mod M`), with a freshly chosen odd multiplier
 *     (thereby invertible mod 2^24) and a random decode map in the VM.
 *  4. Unused operand slots are filled with random noise.
 *  5. Neutral junk instructions are injected into the stream, and all jump
 *     targets are remapped so the program still behaves identically.
 */

const { OPS, MOD, isTerminator, ins } = require('./bytecode');
const { modInverse, coprimeBelow } = require('./utils');

const STRIDE = 5; // opcode + 4 operands per encoded instruction
const OPCODE_SLOT = 0;

/** Build the per-build instruction encoding scheme. */
function prepare(rng) {
  const opnums = Object.create(null);
  const used = new Set();
  for (const name of Object.keys(OPS)) {
    let v;
    do {
      v = rng.int(1, 120000);
    } while (used.has(v));
    used.add(v);
    opnums[name] = v;
  }

  // logical operand index (0=a,1=b,2=c,3=d) -> physical slot (1..4)
  const slotOrder = rng.shuffle([1, 2, 3, 4]);

  const masks = [];
  for (let i = 0; i < STRIDE; i++) {
    const mul = coprimeBelow(rng, MOD) | 1; // odd => invertible mod 2^24
    const add = rng.chance(0.45) ? rng.int(0, MOD - 1) : 0;
    masks.push({ mul, add, inv: modInverse(mul, MOD) });
  }

  // Physical slot of each logical operand.
  const phys = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) phys[i] = slotOrder[i];

  return { opnums, slotOrder, phys, masks, stride: STRIDE, opcodeSlot: OPCODE_SLOT };
}

function encodeValue(mask, value) {
  const v = (((value % MOD) + MOD) % MOD + mask.add) % MOD;
  return (v * mask.mul) % MOD;
}

function decodeValue(mask, enc) {
  const v = (enc * mask.inv) % MOD;
  const d = (v - mask.add) % MOD;
  return d < 0 ? d + MOD : d;
}

/**
 * Fill unused ('X') operand slots with pseudo random noise.  Nothing in the
 * VM ever reads those slots, so this only affects the emitted data.
 */
function fillJunk(protos, rng) {
  for (const proto of protos) {
    for (const i of proto.code) {
      const roles = OPS[i.op].roles;
      const ops = [i.a, i.b, i.c, i.d];
      for (let k = 0; k < 4; k++) {
        if (roles[k] === 'X') ops[k] = rng.int(0, MOD - 1);
      }
      i.a = ops[0];
      i.b = ops[1];
      i.c = ops[2];
      i.d = ops[3];
    }
  }
}

/**
 * Inject neutral instructions (self moves) and remap every jump target so
 * that the inserted instructions do not disturb the program.
 */
function padCode(protos, rng) {
  for (const proto of protos) {
    const code = proto.code;
    const n = code.length;
    if (n === 0) continue;
    const map = new Array(n + 1);
    const out = [];
    for (let i = 0; i < n; i++) {
      if (i > 0 && rng.chance(0.06)) {
        const reg = rng.int(0, Math.max(0, proto.maxRegs - 1));
        out.push(ins('MOVE', reg, reg, 0, 0, code[i].line));
      }
      map[i] = out.length;
      out.push(code[i]);
    }
    map[n] = out.length;
    for (const i of out) {
      if (i.target !== undefined && i.target !== null) {
        if (i.target < 0 || i.target > n) {
          throw new Error(`internal error: jump target ${i.target} out of range`);
        }
        i.target = map[i.target];
      }
    }
    proto.code = out;
  }
}

/** Assert every operand is representable in the encoded word space. */
function validateOperands(protos) {
  for (const proto of protos) {
    for (const i of proto.code) {
      for (const v of [i.a, i.b, i.c, i.d]) {
        if (!Number.isInteger(v) || v < 0 || v >= MOD) {
          throw new Error(`internal error: operand ${v} of ${i.op} out of encoded range`);
        }
      }
      if (isTerminator(i.op) && OPS[i.op].kind !== 'return') {
        if (i.target === undefined || i.target === null) {
          throw new Error(`internal error: ${i.op} without a target`);
        }
      }
    }
  }
}

module.exports = {
  STRIDE,
  OPCODE_SLOT,
  prepare,
  encodeValue,
  decodeValue,
  fillJunk,
  padCode,
  validateOperands,
};