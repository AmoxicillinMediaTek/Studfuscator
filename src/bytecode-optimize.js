'use strict';

/**
 * Studfuscator - conservative bytecode optimizations.
 *
 * The compiler boxes every local into a one-element table so that closures can
 * capture it by reference.  Most locals are never captured, and for those the
 * box is pure overhead: a table allocation per activation plus two table
 * indirections per read/write.  This pass finds box registers that no closure
 * captures and turns them into plain registers.
 *
 * The pass is intentionally conservative.  It only rewrites a register when
 * every use of that register is one of the box operations, so a register that
 * is also used as a temporary value is left untouched.  It does not remove
 * instructions (which would require rewriting jump targets before control-flow
 * flattening), it just replaces the box operations with moves/nil loads.
 */

const { OPS, ins } = require('./bytecode');

/**
 * Every register an instruction touches as a *value*.  Range instructions are
 * expanded explicitly; the operand-role table only names the base registers.
 */
function valueRegs(c) {
  const s = new Set();
  const add = (r) => {
    if (Number.isInteger(r) && r >= 0) s.add(r);
  };
  const range = (from, to) => {
    for (let r = from; r <= to; r++) add(r);
  };

  // CALL/CALLE are special: b is an argument count, not a register.
  if (c.op === 'CALL' || c.op === 'CALLE') {
    add(c.a);
    range(c.c, c.c + c.b - 1);
    return s;
  }
  // RETURN/RETURNE likewise: b is the value count, and a..a+b-1 are values.
  if (c.op === 'RETURN' || c.op === 'RETURNE') {
    range(c.a, c.a + c.b - 1);
    return s;
  }

  const roles = OPS[c.op].roles;
  const vals = [c.a, c.b, c.c, c.d];
  for (let k = 0; k < 4; k++) {
    if (roles[k] === 'R') add(vals[k]);
  }

  switch (c.op) {
    case 'LOADNIL':
      range(c.a, c.b);
      break;
    case 'TOVR':
      range(c.a, c.a + c.b - 1);
      break;
    case 'SETLIST':
      range(c.a, c.a + c.c);
      break;
    case 'CONCAT':
      range(c.b, c.c);
      break;
    case 'FORPREP':
    case 'FORLOOP':
      range(c.a, c.a + 3);
      break;
    case 'TFORCALL':
      range(c.a, c.a + 2);
      range(c.b, c.b + c.c - 1);
      break;
    case 'TFORLOOP':
      range(c.a, c.a + 2);
      break;
    default:
      break;
  }
  return s;
}

/** Rewrite uncaptured box registers of one prototype in place. */
function unboxProto(protos, proto) {
  const code = proto.code;
  if (!code || code.length === 0) return 0;

  // Registers captured by any closure (upvalue kind "local").  At this point
  // in the pipeline CLOSURE's b operand is the compiler's zero-based prototype
  // id; sharding later rewrites it to a one-based physical slot.
  const captured = new Set();
  for (const c of code) {
    if (c.op !== 'CLOSURE') continue;
    const target = protos[c.b];
    if (!target || !target.upvals) continue;
    for (const u of target.upvals) {
      if (u.kind === 'local') captured.add(u.idx);
    }
  }

  const boxLike = new Set();
  const bad = new Set();
  const markBad = (r) => {
    if (Number.isInteger(r) && r >= 0) bad.add(r);
  };

  for (const c of code) {
    switch (c.op) {
      case 'NEWBOX':
      case 'BOXARG':
        boxLike.add(c.a);
        break;
      case 'GETLOCAL':
        // a = destination value register, b = box register
        boxLike.add(c.b);
        markBad(c.a);
        break;
      case 'SETLOCAL':
        // a = source value register, b = box register
        boxLike.add(c.b);
        markBad(c.a);
        break;
      default:
        for (const r of valueRegs(c)) markBad(r);
    }
  }

  const unbox = new Set();
  for (const r of boxLike) {
    if (captured.has(r)) continue;
    if (bad.has(r)) continue;
    unbox.add(r);
  }
  if (unbox.size === 0) return 0;

  let changed = 0;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    switch (c.op) {
      case 'NEWBOX':
        if (unbox.has(c.a)) {
          // The box is empty until its first SETLOCAL; a plain nil matches.
          code[i] = ins('LOADNIL', c.a, c.a, 0, 0, c.line);
          changed++;
        }
        break;
      case 'BOXARG':
        if (unbox.has(c.a)) {
          // The argument already lives in the register; boxing is unnecessary.
          code[i] = ins('MOVE', c.a, c.a, 0, 0, c.line);
          changed++;
        }
        break;
      case 'GETLOCAL':
        if (unbox.has(c.b)) {
          code[i] = ins('MOVE', c.a, c.b, 0, 0, c.line);
          changed++;
        }
        break;
      case 'SETLOCAL':
        if (unbox.has(c.b)) {
          code[i] = ins('MOVE', c.b, c.a, 0, 0, c.line);
          changed++;
        }
        break;
      default:
        break;
    }
  }
  return changed;
}

/** Apply every enabled pass to the prototype list. */
function optimize(protos) {
  let changed = 0;
  for (const proto of protos) changed += unboxProto(protos, proto);
  return changed;
}

module.exports = { optimize, unboxProto, valueRegs };
