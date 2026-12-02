'use strict';

/**
 * Studfuscator - custom instruction set definition.
 *
 * The ISA is a register machine with a four-operand instruction format
 * (a, b, c, d).  Every operand role is declared so that later passes
 * (register randomization, constant randomization, operand masking,
 * sharding) can rewrite operands safely.
 *
 * Operand roles:
 *   R = register index
 *   K = constant pool index
 *   U = upvalue index
 *   P = prototype index
 *   I = immediate value
 *   B = basic block id (control flow flattening)
 *   X = unused
 */

const MOD = 1 << 24; // operand modulus used by the runtime masks
const BIAS = 1 << 20; // bias used to store signed immediates as unsigned
const INT_MIN = -(1 << 19);
const INT_MAX = (1 << 19) - 1;

/** name -> { roles, kind } */
const OPS = {
  // ---- moves and loads -------------------------------------------------
  MOVE: { roles: 'RRXX', kind: 'normal' },
  LOADK: { roles: 'RKXX', kind: 'normal' },
  LOADNIL: { roles: 'RRXX', kind: 'normal' }, // a..b = nil
  LOADBOOL: { roles: 'RIXX', kind: 'normal' },
  LOADINT: { roles: 'RIXX', kind: 'normal' }, // immediate is biased
  GETVR: { roles: 'RIXX', kind: 'normal' }, // read multivalue slot
  TOVR: { roles: 'RIXX', kind: 'normal' }, // write multivalue slots
  NEWBOX: { roles: 'RXXX', kind: 'normal' }, // fresh local cell
  BOXARG: { roles: 'RIXX', kind: 'normal' }, // R[a] = box(args[i])

  // ---- variables -------------------------------------------------------
  GETLOCAL: { roles: 'RRXX', kind: 'normal' },
  SETLOCAL: { roles: 'RRXX', kind: 'normal' },
  GETGLOBAL: { roles: 'RKXX', kind: 'normal' },
  SETGLOBAL: { roles: 'RKXX', kind: 'normal' },
  GETUP: { roles: 'RUXX', kind: 'normal' },
  SETUP: { roles: 'RUXX', kind: 'normal' },

  // ---- tables ----------------------------------------------------------
  GETIDX: { roles: 'RRRX', kind: 'normal' },
  GETIDXK: { roles: 'RRKX', kind: 'normal' },
  SETIDX: { roles: 'RRRX', kind: 'normal' },
  SETIDXK: { roles: 'RRKX', kind: 'normal' },
  NEWTABLE: { roles: 'RXXX', kind: 'normal' },
  SETLIST: { roles: 'RIIX', kind: 'normal' }, // t=R[a], start=b, count=c, values R[a+1..]
  SETLISTV: { roles: 'RIIX', kind: 'normal' }, // as above + multivalue tail

  // ---- arithmetic / logic ---------------------------------------------
  ADD: { roles: 'RRRX', kind: 'normal' },
  SUB: { roles: 'RRRX', kind: 'normal' },
  MUL: { roles: 'RRRX', kind: 'normal' },
  DIV: { roles: 'RRRX', kind: 'normal' },
  MOD: { roles: 'RRRX', kind: 'normal' },
  POW: { roles: 'RRRX', kind: 'normal' },
  CONCAT: { roles: 'RRRX', kind: 'normal' },
  UNM: { roles: 'RRXX', kind: 'normal' },
  NOT: { roles: 'RRXX', kind: 'normal' },
  LEN: { roles: 'RRXX', kind: 'normal' },
  EQ: { roles: 'RRRX', kind: 'normal' },
  NE: { roles: 'RRRX', kind: 'normal' },
  LT: { roles: 'RRRX', kind: 'normal' },
  LE: { roles: 'RRRX', kind: 'normal' },
  GT: { roles: 'RRRX', kind: 'normal' },
  GE: { roles: 'RRRX', kind: 'normal' },

  // ---- calls and returns ----------------------------------------------
  CALL: { roles: 'RRRI', kind: 'normal' }, // fn R[a], nargs=b, args R[c..], mode=d
  CALLE: { roles: 'RRRI', kind: 'normal' }, // as CALL, multivalue args appended
  RETURN: { roles: 'RIXX', kind: 'return' },
  RETURNV: { roles: 'XXXX', kind: 'return' },
  RETURNE: { roles: 'RIXX', kind: 'return' },
  VARARGVR: { roles: 'XXXX', kind: 'normal' },

  // ---- control flow ----------------------------------------------------
  JMP: { roles: 'XXXB', kind: 'jump' },
  JMPIF: { roles: 'RXXB', kind: 'branch' },
  JMPIFNOT: { roles: 'RXXB', kind: 'branch' },
  FORPREP: { roles: 'RXXB', kind: 'branch' },
  FORLOOP: { roles: 'RXXB', kind: 'branch' },
  TFORCALL: { roles: 'RRIX', kind: 'normal' },
  TFORLOOP: { roles: 'RRXB', kind: 'branch' },
  CLOSURE: { roles: 'RPXX', kind: 'normal' },
};

const OP_NAMES = Object.keys(OPS);

/** Result modes for CALL/CALLE (the d operand). */
const CALL_DISCARD = 0;
const CALL_VARIABLE = 255; // sentinel: all results go to the multivalue list

function isJump(op) {
  return OPS[op].kind === 'jump';
}

function isBranch(op) {
  return OPS[op].kind === 'branch';
}

function isTerminator(op) {
  const k = OPS[op].kind;
  return k === 'jump' || k === 'branch' || k === 'return';
}

/** Build an instruction object. */
function ins(op, a, b, c, d, line) {
  if (!OPS[op]) throw new Error(`unknown opcode ${op}`);
  return { op, a: a | 0, b: b | 0, c: c | 0, d: d | 0, line: line || 0 };
}

module.exports = {
  MOD,
  BIAS,
  INT_MIN,
  INT_MAX,
  OPS,
  OP_NAMES,
  CALL_DISCARD,
  CALL_VARIABLE,
  RESULT_DISCARD: 0,
  RESULT_VARIABLE: 255,
  isJump,
  isBranch,
  isTerminator,
  ins,
};
