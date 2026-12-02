'use strict';

/**
 * Studfuscator - instruction sharding.
 *
 * A prototype's encoded instruction stream is never stored as one readable
 * array.  It is cut into fixed size shards, each shard is stored under a
 * fresh random numeric key inside a table whose entries are emitted in a
 * random order, and the key list itself is scrambled.  The VM therefore has
 * to resolve every shard boundary at run time, and no shard is contiguous
 * with its logical neighbours anywhere in the output.
 *
 * The prototype table itself is permuted as well and every CLOSURE reference
 * is rewritten, so function order in the output says nothing about the
 * function order in the source.
 */

const { OPS } = require('./bytecode');
const { encodeValue } = require('./instruction-randomizer');
const { Rng } = require('./utils');

const STRIDE = 5;

/** Encode one instruction into `STRIDE` masked words. */
function encodeInstruction(ins, plan, out) {
  const roles = OPS[ins.op].roles;
  const ops = [ins.a, ins.b, ins.c, ins.d];
  const word = [0, 0, 0, 0, 0];
  word[0] = encodeValue(plan.masks[0], plan.opnums[ins.op]);
  for (let k = 0; k < 4; k++) {
    const phys = plan.phys[k];
    word[phys] = encodeValue(plan.masks[phys], ops[k]);
  }
  for (let i = 0; i < STRIDE; i++) out.push(word[i]);
  return roles;
}

function chunkRange(start, end, size) {
  return Math.floor((end + size - 1) / size) - Math.floor(start / size);
}

/**
 * Phase one: decide the shard geometry and permute the prototype table.
 *
 * Nothing here depends on the final instruction count, so this can run before
 * control flow flattening rewrites (and slightly grows) every function body.
 */
function planShards(protos, rng) {
  const count = protos.length;

  // --- permute the prototype table -------------------------------------
  const order = rng.shuffle(protos.map((_, i) => i)); // order[p] = proto index
  const physOfProto = new Array(count);
  for (let p = 0; p < count; p++) physOfProto[order[p]] = p + 1; // 1-based

  for (const proto of protos) {
    for (const i of proto.code) {
      if (OPS[i.op].roles[1] === 'P') {
        const id = i.b;
        if (id < 0 || id >= count) throw new Error(`internal error: prototype ${id} out of range`);
        i.b = physOfProto[id];
      }
    }
  }

  const chunkSize = rng.int(4, 20);
  // One fresh stream seed per prototype: the shard keys and their storage
  // order are drawn from it when the (flattened) stream is actually cut.
  const keySeeds = order.map(() => rng.int(1, 0x7ffffff));

  return { count, chunkSize, order, physOfProto, keySeeds };
}

/**
 * Phase two: cut every (flattened) instruction stream into keyed shards.
 */
function cutShards(protos, plan, geometry) {
  const { count, order, chunkSize, keySeeds, physOfProto } = geometry;

  const serialized = [];
  for (let oi = 0; oi < order.length; oi++) {
    const protoIdx = order[oi];
    const rng = new Rng(keySeeds[oi]);
    const proto = protos[protoIdx];
    const words = [];
    for (const i of proto.code) encodeInstruction(i, plan, words);
    const n = proto.code.length;
    const nchunks = chunkRange(0, n, chunkSize);
    const chunks = [];
    for (let c = 0; c < nchunks; c++) {
      const from = c * chunkSize * STRIDE;
      const to = Math.min(words.length, (c + 1) * chunkSize * STRIDE);
      chunks.push({ key: rng.int(1, 4000000), words: words.slice(from, to) });
    }
    // storage order of the shards is random as well
    const storeOrder = rng.shuffle(chunks.map((_, i) => i));
    const chunkKeys = chunks.map((c) => c.key);
    const stored = storeOrder.map((i) => chunks[i]);

    const upvals = proto.upvals.map((u) => ({
      kind: u.kind === 'local' ? 0 : 1,
      idx: u.idx,
    }));

    serialized.push({
      name: proto.name,
      nparams: proto.nparams,
      isVararg: proto.isVararg,
      maxRegs: proto.maxRegs,
      n,
      chunkSize,
      chunkKeys,
      stored,
      bt: proto.bt,
      blocks: proto.blocks,
      upvals,
      protoIndex: protoIdx,
    });
  }

  let shardCount = 0;
  for (const sp of serialized) shardCount += sp.chunkKeys.length;

  return {
    protoCount: count,
    chunkSize,
    shardCount,
    protos: serialized,
    /// physical slot (1-based) -> compiler prototype id (0-based)
    protoIdOf: order,
    physOfProto,
    /// physical slot of the main chunk
    mainSlot: physOfProto[0],
  };
}

module.exports = { planShards, cutShards, STRIDE, encodeInstruction };