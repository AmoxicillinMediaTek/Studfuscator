'use strict';

/**
 * Studfuscator - control flow flattening.
 *
 * The compiled function body is split into basic blocks, the blocks are laid
 * out in a freshly randomized order, and every control transfer is rewritten
 * as an indirect edge: an instruction carries a *block id* which is resolved
 * at run time through a per-prototype block map.  As a consequence the
 * original adjacency of the program disappears from the emitted stream.
 */

const { OPS, isTerminator, ins } = require('./bytecode');

/** Split a prototype's code into basic blocks and flatten its edges. */
function flattenProto(proto, rng) {
  const code = proto.code;
  const n = code.length;
  if (n === 0) {
    proto.bt = [];
    proto.blocks = 0;
    return;
  }

  // A jump may point one past the last instruction (function epilogue).
  let tailNeeded = false;
  for (const i of code) {
    if (i.target !== undefined && i.target !== null) {
      if (!Number.isInteger(i.target) || i.target < 0 || i.target > n) {
        throw new Error(`internal error: bad jump target ${i.target}`);
      }
      if (i.target === n) tailNeeded = true;
    }
  }
  if (tailNeeded) code.push(ins('RETURN', 0, 0, 0, 0, code[n - 1].line));
  const N = code.length;

  // --- leaders -----------------------------------------------------------
  const leader = new Uint8Array(N + 1);
  leader[0] = 1;
  for (let i = 0; i < N; i++) {
    const c = code[i];
    if (c.target !== undefined && c.target !== null) leader[c.target] = 1;
    if (isTerminator(c.op) && i + 1 < N) leader[i + 1] = 1;
  }

  // --- blocks ------------------------------------------------------------
  const blocks = [];
  for (let i = 0; i < N; i++) {
    if (leader[i]) blocks.push({ start: i, end: N });
  }
  for (let b = 0; b < blocks.length; b++) {
    blocks[b].end = b + 1 < blocks.length ? blocks[b + 1].start : N;
  }
  const blockOfStart = new Map();
  for (let b = 0; b < blocks.length; b++) blockOfStart.set(blocks[b].start, b);

  // Append an explicit edge to blocks that fall through, so that the layout
  // may be permuted without changing semantics.
  for (const blk of blocks) {
    const last = code[blk.end - 1];
    blk.terminated = isTerminator(last.op);
    if (!blk.terminated) {
      blk.fallsTo = blk.end; // always a leader (or the final return tail)
    }
  }
  // The very last block is guaranteed to end in RETURN by the compiler, but
  // be defensive: if it does not, terminate it explicitly.
  const lastBlock = blocks[blocks.length - 1];
  if (!lastBlock.terminated) {
    code.push(ins('RETURN', 0, 0, 0, 0, code[N - 1].line));
    lastBlock.end = code.length;
    lastBlock.terminated = true;
    lastBlock.fallsTo = null;
  }

  // --- fresh, non-sequential block ids -----------------------------------
  const usedIds = new Set();
  for (const blk of blocks) {
    let id;
    do {
      id = rng.int(1, 900000);
    } while (usedIds.has(id));
    usedIds.add(id);
    blk.id = id;
  }

  // --- randomized layout -------------------------------------------------
  // The entry block must stay first: the interpreter always starts at pc 1.
  const order = rng.shuffle(blocks.map((_, i) => i));
  const entryAt = order.indexOf(0);
  if (entryAt > 0) {
    order.splice(entryAt, 1);
    order.unshift(0);
  }
  const newCode = [];
  const bt = [];
  for (const b of order) {
    const blk = blocks[b];
    blk.newStart = newCode.length;
    for (let i = blk.start; i < blk.end; i++) newCode.push(code[i]);
    const tailOp = OPS[code[blk.end - 1].op].kind;
    if (!blk.terminated) {
      newCode.push(ins('JMP', 0, 0, 0, 0, code[blk.end - 1].line));
      blk.jmpAt = blk.newStart + (blk.end - blk.start);
    } else if (tailOp === 'branch') {
      // A conditional transfer has two successors.  The taken edge carries a
      // block id; the fall through edge gets an explicit edge instruction so
      // that the layout can be permuted without changing control flow.
      if (blk.end >= N) throw new Error('internal error: trailing conditional branch');
      newCode.push(ins('JMP', 0, 0, 0, 0, code[blk.end - 1].line));
      blk.fallJmpAt = newCode.length - 1;
    }
    bt.push([blk.id, blk.newStart]);
  }

  // --- rewrite edges to block ids ---------------------------------------
  const targetBlockId = (pc) => {
    const b = blockOfStart.get(pc);
    if (b === undefined) throw new Error(`internal error: jump into the middle of a block at ${pc}`);
    return blocks[b].id;
  };
  for (const blk of blocks) {
    const tail = newCode[blk.newStart + (blk.end - blk.start) - 1];
    const kind = OPS[tail.op].kind;
    if (kind === 'jump' || kind === 'branch') {
      tail.d = targetBlockId(tail.target);
      delete tail.target;
    }
    if (!blk.terminated) {
      const j = newCode[blk.jmpAt];
      j.d = targetBlockId(blk.fallsTo);
    } else if (blk.fallJmpAt !== undefined) {
      newCode[blk.fallJmpAt].d = targetBlockId(blk.end);
    }
  }

  proto.code = newCode;
  proto.bt = bt;
  proto.blocks = blocks.length;
}

function flatten(protos, rng) {
  for (const proto of protos) flattenProto(proto, rng);
}

module.exports = { flatten, flattenProto };