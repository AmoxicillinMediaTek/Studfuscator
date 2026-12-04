'use strict';

/**
 * Studfuscator - AST -> custom bytecode compiler.
 *
 * Design notes
 * ------------
 * * Register machine. Every lexical variable lives in a heap "cell" (a box)
 *   so that closures, loops and recursion all behave exactly like Lua 5.1.
 * * Multi-value expressions (calls, `...`) are handled with two mechanisms:
 *   fixed result modes for call instructions, and a runtime multivalue list
 *   (VR) for the "variable" tail case (`f(g())`, `return f()`, `{f()}`).
 * * Method calls compile to the classic `obj.m(obj, ...)` form with an
 *   explicit self argument, preserving Lua 5.1 semantics.
 * * `and`/`or` short-circuit through conditional jumps, `not`, comparisons
 *   and arithmetic map 1:1 onto VM opcodes so Lua 5.1 semantics (metamethods,
 *   error messages, integer-valued doubles, NaN quirks) are preserved.
 */

const { ins, INT_MIN, INT_MAX, BIAS } = require('./bytecode');
const { StudError } = require('./utils');

const RESULT_DISCARD = 0;
const RESULT_VARIABLE = 255;

const LINE_MOD = 1 << 16;

/* -------------------------------------------------------------------------- */
/* Constant pool                                                               */
/* -------------------------------------------------------------------------- */

class ConstPool {
  constructor() {
    this.map = new Map();
    this.list = [];
  }

  add(kind, value) {
    const key = kind === 'number' ? `n:${value}` : `s:${value.toString('binary')}`;
    if (this.map.has(key)) return this.map.get(key);
    const idx = this.list.length + 1; // 1-based
    this.list.push({ kind, value, index: idx });
    this.map.set(key, idx);
    return idx;
  }

  string(buf) {
    return this.add('string', buf);
  }

  number(n) {
    return this.add('number', n);
  }
}

/* -------------------------------------------------------------------------- */
/* Function state                                                              */
/* -------------------------------------------------------------------------- */

class FuncState {
  constructor(compiler, parent, opts) {
    this.compiler = compiler;
    this.parent = parent;
    this.proto = {
      id: compiler.protos.length,
      name: opts.name,
      line: opts.line || 0,
      parent: parent ? parent.proto.id : null,
      nparams: opts.nparams || 0,
      isVararg: !!opts.isVararg,
      maxRegs: 2,
      code: [],
      upvals: [],
      children: [],
    };
    compiler.protos.push(this.proto);
    if (parent) parent.proto.children.push(this.proto.id);
    this.top = opts.nparams || 0;
    this.proto.maxRegs = Math.max(this.proto.maxRegs, this.top);
    this.actives = [];
    this.blocks = [];
    this.loops = [];
    this.labels = [];
  }

  get code() {
    return this.proto.code;
  }

  emit(op, a, b, c, d, line) {
    this.proto.code.push(ins(op, a || 0, b || 0, c || 0, d || 0, line || this.proto.line));
    return this.proto.code.length - 1;
  }

  reserve(n) {
    const r = this.top;
    this.top += n;
    if (this.top > this.proto.maxRegs) this.proto.maxRegs = this.top;
    return r;
  }

  mark() {
    return this.top;
  }

  reset(m) {
    this.top = m;
  }

  newLabel(name) {
    const l = { id: this.labels.length, name: name || 'L', pc: -1, jumps: [] };
    this.labels.push(l);
    return l;
  }

  placeLabel(l) {
    l.pc = this.code.length;
  }

  emitJumpTo(op, reg, label, line) {
    const pc = this.emit(op, reg, 0, 0, 0, line);
    label.jumps.push(pc);
    return pc;
  }

  finishLabels() {
    for (const l of this.labels) {
      if (l.pc === -1) {
        throw new StudError(`internal error: label '${l.name}' never placed`);
      }
      for (const pc of l.jumps) this.code[pc].target = l.pc;
    }
  }

  /* ------------------------------- scopes ------------------------------- */

  enterBlock() {
    this.blocks.push({ top: this.top, nactives: this.actives.length });
  }

  leaveBlock() {
    const b = this.blocks.pop();
    this.top = b.top;
    this.actives.length = b.nactives;
  }

  activate(name, reg) {
    for (let i = this.actives.length - 1; i >= 0; i--) {
      if (this.actives[i].name === name) {
        // Shadowing: keep the stack consistent, register differs.
        break;
      }
    }
    this.actives.push({ name, reg });
  }

  resolveVar(name) {
    for (let i = this.actives.length - 1; i >= 0; i--) {
      if (this.actives[i].name === name) return { kind: 'local', reg: this.actives[i].reg };
    }
    for (let i = 0; i < this.proto.upvals.length; i++) {
      if (this.proto.upvals[i].name === name) return { kind: 'upval', idx: i };
    }
    if (this.parent) {
      const p = this.parent.resolveVar(name);
      if (p.kind === 'global') return p;
      const idx = this.proto.upvals.length;
      if (p.kind === 'local') this.proto.upvals.push({ name, kind: 'local', idx: p.reg });
      else this.proto.upvals.push({ name, kind: 'upval', idx: p.idx });
      return { kind: 'upval', idx };
    }
    return { kind: 'global' };
  }

  resolveGlobal(name) {
    return this.compiler.pool.string(Buffer.from(name, 'utf8'));
  }

  enterLoop() {
    const ctx = { breaks: [], label: this.newLabel('break') };
    this.loops.push(ctx);
    return ctx;
  }

  leaveLoop() {
    const ctx = this.loops.pop();
    this.placeLabel(ctx.label);
    return ctx;
  }
}

/* -------------------------------------------------------------------------- */
/* Expression classification                                                   */
/* -------------------------------------------------------------------------- */

function isMultiExpr(node) {
  return node.type === 'Call' || node.type === 'Vararg';
}

/* -------------------------------------------------------------------------- */
/* Compiler                                                                    */
/* -------------------------------------------------------------------------- */

class Compiler {
  constructor(options) {
    this.options = options || {};
    this.filename = this.options.filename || '<input>';
    this.pool = new ConstPool();
    this.protos = [];
  }

  error(msg, node) {
    throw new StudError(msg, { file: this.filename, line: node && node.line ? node.line : 0 });
  }

  compile(chunk) {
    const fs = new FuncState(this, null, {
      name: 'main',
      line: 1,
      nparams: 0,
      isVararg: true,
    });
    fs.enterBlock();
    this.compileBlock(fs, chunk.body);
    fs.emit('RETURN', 0, 0, 0, 0, chunk.line);
    fs.leaveBlock();
    fs.finishLabels();
    return {
      protos: this.protos,
      pool: this.pool,
      main: 0,
    };
  }

  /* ------------------------------ statements ---------------------------- */

  compileBlock(fs, block) {
    for (const st of block.stats) this.compileStatement(fs, st);
  }

  compileScopedBlock(fs, block) {
    fs.enterBlock();
    this.compileBlock(fs, block);
    fs.leaveBlock();
  }

  compileStatement(fs, node) {
    switch (node.type) {
      case 'LocalStatement':
        return this.compileLocal(fs, node);
      case 'LocalFunctionStatement':
        return this.compileLocalFunction(fs, node);
      case 'AssignmentStatement':
        return this.compileAssignment(fs, node);
      case 'CallStatement': {
        const entry = fs.mark();
        this.emitMultiExpr(fs, node.expr, { mode: RESULT_DISCARD });
        fs.reset(entry);
        return;
      }
      case 'DoStatement':
        return this.compileScopedBlock(fs, node.body);
      case 'WhileStatement':
        return this.compileWhile(fs, node);
      case 'RepeatStatement':
        return this.compileRepeat(fs, node);
      case 'IfStatement':
        return this.compileIf(fs, node);
      case 'NumericForStatement':
        return this.compileNumericFor(fs, node);
      case 'GenericForStatement':
        return this.compileGenericFor(fs, node);
      case 'ReturnStatement':
        return this.compileReturn(fs, node);
      case 'BreakStatement': {
        if (fs.loops.length === 0) this.error("no loop to break", node);
        const ctx = fs.loops[fs.loops.length - 1];
        fs.emitJumpTo('JMP', 0, ctx.label, node.line);
        return;
      }
      default:
        this.error(`internal error: unsupported statement '${node.type}'`, node);
    }
  }

  compileLocal(fs, node) {
    const entry = fs.mark();
    const n = node.names.length;
    const base = fs.reserve(n);
    this.compileExprListTo(fs, node.exprs, base, n);
    for (let i = 0; i < n; i++) {
      const reg = fs.reserve(1);
      fs.emit('NEWBOX', reg, 0, 0, 0, node.line);
      fs.emit('SETLOCAL', base + i, reg, 0, 0, node.line);
      fs.activate(node.names[i], reg);
    }
  }

  compileLocalFunction(fs, node) {
    const reg = fs.reserve(1);
    fs.emit('NEWBOX', reg, 0, 0, 0, node.line);
    fs.activate(node.name, reg);
    const t = fs.reserve(1);
    this.compileFunction(fs, node.func, t);
    fs.emit('SETLOCAL', t, reg, 0, 0, node.line);
    fs.reset(reg + 1);
  }

  compileAssignment(fs, node) {
    const entry = fs.mark();
    // 1. Resolve every target primary expression first (Lua evaluation order).
    const targets = [];
    for (const t of node.targets) {
      if (t.type === 'Name') {
        const v = fs.resolveVar(t.name);
        if (v.kind === 'local') targets.push({ kind: 'local', reg: v.reg });
        else if (v.kind === 'upval') targets.push({ kind: 'upval', idx: v.idx });
        else targets.push({ kind: 'global', k: fs.resolveGlobal(t.name) });
      } else if (t.type === 'Index') {
        const o = fs.reserve(1);
        this.exprToReg(fs, t.obj, o);
        if (t.key.type === 'String') {
          targets.push({ kind: 'idxk', obj: o, k: this.pool.string(t.key.value) });
        } else {
          const kk = fs.reserve(1);
          this.exprToReg(fs, t.key, kk);
          targets.push({ kind: 'idx', obj: o, key: kk });
        }
      } else {
        this.error('cannot assign to this expression', t);
      }
    }
    // 2. Evaluate the right hand side into reserved slots.
    const count = targets.length;
    const base = fs.reserve(count);
    this.compileExprListTo(fs, node.exprs, base, count);
    // 3. Perform the stores, left to right.
    for (let i = 0; i < count; i++) {
      const t = targets[i];
      const v = base + i;
      switch (t.kind) {
        case 'local': fs.emit('SETLOCAL', v, t.reg, 0, 0, node.line); break;
        case 'upval': fs.emit('SETUP', v, t.idx, 0, 0, node.line); break;
        case 'global': fs.emit('SETGLOBAL', v, t.k, 0, 0, node.line); break;
        case 'idxk': fs.emit('SETIDXK', v, t.obj, t.k, 0, node.line); break;
        case 'idx': fs.emit('SETIDX', v, t.obj, t.key, 0, node.line); break;
        default: this.error('internal error: bad assignment target', node);
      }
    }
    fs.reset(entry);
  }

  compileWhile(fs, node) {
    const entry = fs.mark();
    const start = fs.newLabel('while.start');
    const end = fs.newLabel('while.end');
    fs.enterBlock();
    const loop = fs.enterLoop();
    fs.placeLabel(start);
    const c = fs.reserve(1);
    this.exprToReg(fs, node.cond, c);
    fs.emitJumpTo('JMPIFNOT', c, end, node.line);
    this.compileBlock(fs, node.body);
    fs.emitJumpTo('JMP', 0, start, node.line);
    fs.leaveLoop();
    (void loop);
    fs.placeLabel(end);
    fs.leaveBlock();
    fs.reset(entry);
  }

  compileRepeat(fs, node) {
    const entry = fs.mark();
    const start = fs.newLabel('repeat.start');
    const end = fs.newLabel('repeat.end');
    fs.enterBlock();
    fs.enterLoop();
    fs.placeLabel(start);
    this.compileBlock(fs, node.body);
    const c = fs.reserve(1);
    this.exprToReg(fs, node.cond, c);
    fs.emitJumpTo('JMPIF', c, end, node.line);
    fs.emitJumpTo('JMP', 0, start, node.line);
    fs.leaveLoop();
    fs.placeLabel(end);
    fs.leaveBlock();
    fs.reset(entry);
  }

  compileIf(fs, node) {
    const entry = fs.mark();
    const end = fs.newLabel('if.end');
    for (const clause of node.clauses) {
      const next = fs.newLabel('if.next');
      const c = fs.reserve(1);
      this.exprToReg(fs, clause.cond, c);
      fs.reset(c);
      fs.emitJumpTo('JMPIFNOT', c, next, node.line);
      this.compileScopedBlock(fs, clause.body);
      fs.emitJumpTo('JMP', 0, end, node.line);
      fs.placeLabel(next);
    }
    if (node.elseBody) this.compileScopedBlock(fs, node.elseBody);
    fs.placeLabel(end);
    fs.reset(entry);
  }

  compileNumericFor(fs, node) {
    const entry = fs.mark();
    fs.enterBlock();
    const base = fs.reserve(4); // init, limit, step, internal index
    this.exprToReg(fs, node.init, base);
    this.exprToReg(fs, node.limit, base + 1);
    if (node.step) this.exprToReg(fs, node.step, base + 2);
    else fs.emit('LOADINT', base + 2, 1 + BIAS, 0, 0, node.line);

    const body = fs.newLabel('for.body');
    const end = fs.newLabel('for.end');
    fs.enterLoop();
    fs.emitJumpTo('FORPREP', base, end, node.line);
    fs.placeLabel(body);

    // The control variable is a fresh cell for every iteration (Lua 5.1
    // closure semantics for loop variables).
    fs.enterBlock();
    const reg = fs.reserve(1);
    fs.emit('NEWBOX', reg, 0, 0, 0, node.line);
    fs.emit('SETLOCAL', base, reg, 0, 0, node.line);
    fs.activate(node.name, reg);
    this.compileBlock(fs, node.body);
    fs.leaveBlock();

    fs.emitJumpTo('FORLOOP', base, body, node.line);
    fs.leaveLoop();
    fs.placeLabel(end);
    fs.leaveBlock();
    fs.reset(entry);
  }

  compileGenericFor(fs, node) {
    const entry = fs.mark();
    fs.enterBlock();
    const base = fs.reserve(3);
    const exprs = node.exprs;
    const ne = exprs.length;
    // The last expression may yield the whole (iterator, state, control)
    // triple; earlier ones are truncated to a single value.
    // The last expression may spread over the remaining slots (`next, t, nil`
    // style lists); everything the call returns already lands in them, so only
    // a single valued tail has to have the remaining slots cleared.
    const last = ne - 1;
    const spread = isMultiExpr(exprs[last]);
    for (let i = 0; i < 3; i++) {
      if (i < last) {
        this.exprToReg(fs, exprs[i], base + i);
      } else if (i === last) {
        if (spread) this.emitMultiExpr(fs, exprs[i], { mode: 3 - i, dest: base + i });
        else this.exprToReg(fs, exprs[i], base + i);
      } else if (!spread) {
        fs.emit('LOADNIL', base + i, base + i, 0, 0, node.line);
      }
    }
    const loopStart = fs.newLabel('gfor.call');
    const end = fs.newLabel('gfor.end');
    fs.enterLoop();
    fs.placeLabel(loopStart);
    const n = node.names.length;
    const vb = fs.reserve(n);
    fs.emit('TFORCALL', base, vb, n, 0, node.line);
    fs.emitJumpTo('TFORLOOP', base, end, node.line);
    fs.enterBlock();
    for (let i = 0; i < n; i++) {
      const reg = fs.reserve(1);
      fs.emit('NEWBOX', reg, 0, 0, 0, node.line);
      fs.emit('SETLOCAL', vb + i, reg, 0, 0, node.line);
      fs.activate(node.names[i], reg);
    }
    this.compileBlock(fs, node.body);
    fs.leaveBlock();
    fs.emitJumpTo('JMP', 0, loopStart, node.line);
    fs.leaveLoop();
    fs.placeLabel(end);
    fs.leaveBlock();
    fs.reset(entry);
  }

  compileReturn(fs, node) {
    const entry = fs.mark();
    const exprs = node.exprs;
    if (exprs.length === 0) {
      fs.emit('RETURN', 0, 0, 0, 0, node.line);
      fs.reset(entry);
      return;
    }
    const last = exprs[exprs.length - 1];
    const lastIsMulti = isMultiExpr(last);
    const fixed = exprs.length - 1; // values before a variable tail
    let base = 0;
    if (fixed > 0) base = fs.reserve(fixed);
    for (let i = 0; i < fixed; i++) {
      this.exprToReg(fs, exprs[i], base + i);
    }
    if (lastIsMulti) {
      this.exprToVR(fs, last);
      fs.emit('RETURNE', base, fixed, 0, 0, node.line);
    } else {
      if (exprs.length === 1) {
        // A single, non-multi expression returns exactly one value, so it can
        // go straight into a register and be returned by RETURN.  The old path
        // routed it through the multivalue list (TOVR + RETURNV), which costs
        // an extra instruction and an unpack on every such return.
        const t = fs.reserve(1);
        this.exprToReg(fs, last, t);
        fs.emit('RETURN', t, 1, 0, 0, node.line);
      } else {
        this.exprToReg(fs, last, base + fixed);
        fs.emit('RETURN', base, exprs.length, 0, 0, node.line);
      }
    }
    fs.reset(entry);
  }

  /* ----------------------------- expressions ---------------------------- */

  /**
   * Compile `expr` into register `target` (which must already be reserved).
   * Register `top` is restored on exit.
   */
  exprToReg(fs, node, target) {
    const entry = fs.mark();
    this._exprToReg(fs, node, target);
    fs.reset(entry);
  }

  _exprToReg(fs, node, target) {
    const line = node.line;
    switch (node.type) {
      case 'Nil':
        fs.emit('LOADNIL', target, target, 0, 0, line);
        return;
      case 'True':
        fs.emit('LOADBOOL', target, 1, 0, 0, line);
        return;
      case 'False':
        fs.emit('LOADBOOL', target, 0, 0, 0, line);
        return;
      case 'Number': {
        const v = node.value;
        if (Number.isInteger(v) && v >= INT_MIN && v <= INT_MAX) {
          fs.emit('LOADINT', target, v + BIAS, 0, 0, line);
        } else if (!isFinite(v)) {
          this.error('numeric constant is not finite (NaN/Infinity) and cannot be encoded', node);
        } else {
          fs.emit('LOADK', target, this.pool.number(v), 0, 0, line);
        }
        return;
      }
      case 'String':
        fs.emit('LOADK', target, this.pool.string(node.value), 0, 0, line);
        return;
      case 'Vararg': {
        if (!fs.proto.isVararg) this.error("cannot use '...' outside a vararg function", node);
        fs.emit('GETVR', target, 0, 0, 0, line);
        return;
      }
      case 'Name': {
        const v = fs.resolveVar(node.name);
        if (v.kind === 'local') fs.emit('GETLOCAL', target, v.reg, 0, 0, line);
        else if (v.kind === 'upval') fs.emit('GETUP', target, v.idx, 0, 0, line);
        else fs.emit('GETGLOBAL', target, fs.resolveGlobal(node.name), 0, 0, line);
        return;
      }
      case 'Paren':
        this._exprToReg(fs, node.expr, target);
        return;
      case 'Index': {
        const o = fs.reserve(1);
        this.exprToReg(fs, node.obj, o);
        if (node.key.type === 'String') {
          fs.emit('GETIDXK', target, o, this.pool.string(node.key.value), 0, line);
        } else {
          const kk = fs.reserve(1);
          this.exprToReg(fs, node.key, kk);
          fs.emit('GETIDX', target, o, kk, 0, line);
        }
        return;
      }
      case 'Call':
        this.emitCall(fs, node, { mode: 1, dest: target });
        return;
      case 'Function':
        this.compileFunction(fs, node, target);
        return;
      case 'Table':
        this.compileTable(fs, node, target);
        return;
      case 'BinOp':
        this.compileBinOp(fs, node, target);
        return;
      case 'UnOp': {
        const a = fs.reserve(1);
        this.exprToReg(fs, node.arg, a);
        switch (node.op) {
          case '-': fs.emit('UNM', target, a, 0, 0, line); break;
          case 'not': fs.emit('NOT', target, a, 0, 0, line); break;
          case '#': fs.emit('LEN', target, a, 0, 0, line); break;
          default: this.error(`internal error: unsupported unary operator '${node.op}'`, node);
        }
        return;
      }
      default:
        this.error(`internal error: unsupported expression '${node.type}'`, node);
    }
  }

  /**
   * Evaluate a multi-valued expression (`Call` or `Vararg`) according to
   * `opts`. `RESULT_VARIABLE` spreads every value into the VR list, a numeric
   * `mode` produces exactly that many values in registers
   * `[opts.dest, opts.dest + mode - 1]`, and `RESULT_DISCARD` throws them away
   * (varargs have no side effects, so they are simply skipped).
   */
  emitMultiExpr(fs, node, opts) {
    if (node.type === 'Call') {
      this.emitCall(fs, node, opts);
      return;
    }
    if (node.type === 'Vararg') {
      if (!fs.proto.isVararg) this.error("cannot use '...' outside a vararg function", node);
      const mode = opts.mode === undefined ? 1 : opts.mode;
      if (mode === RESULT_VARIABLE) {
        fs.emit('VARARGVR', 0, 0, 0, 0, node.line);
        return;
      }
      if (mode === RESULT_DISCARD) return;
      for (let i = 0; i < mode; i++) {
        fs.emit('GETVR', opts.dest + i, i, 0, 0, node.line);
      }
      return;
    }
    this.error(`internal error: unsupported multi-valued expression '${node.type}'`, node);
  }

  /** Compile an expression whose value may be multiple into the VR list. */
  exprToVR(fs, node) {
    const entry = fs.mark();
    if (node.type === 'Call' || node.type === 'Vararg') {
      this.emitMultiExpr(fs, node, { mode: RESULT_VARIABLE });
    } else if (node.type === 'Paren') {
      const t = fs.reserve(1);
      this._exprToReg(fs, node.expr, t);
      fs.emit('TOVR', t, 1, 0, 0, node.line);
    } else {
      const t = fs.reserve(1);
      this._exprToReg(fs, node, t);
      fs.emit('TOVR', t, 1, 0, 0, node.line);
    }
    fs.reset(entry);
  }

  /**
   * Evaluate `exprs` producing exactly `count` values in registers
   * [base, base+count-1] (which the caller has reserved).
   */
  compileExprListTo(fs, exprs, base, count) {
    const entry = fs.mark();
    const n = exprs.length;
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      if (i < count) {
        if (last && isMultiExpr(exprs[i])) {
          const want = count - i;
          this.emitMultiExpr(fs, exprs[i], { mode: want, dest: base + i });
        } else {
          this.exprToReg(fs, exprs[i], base + i);
        }
      } else {
        // extra values are evaluated and discarded
        const t = fs.reserve(1);
        if (last && isMultiExpr(exprs[i])) {
          this.emitMultiExpr(fs, exprs[i], { mode: RESULT_DISCARD });
        } else {
          this.exprToReg(fs, exprs[i], t);
        }
        fs.reset(base + count);
      }
    }
    // A multi-valued last expression already filled every remaining slot.
    const spread = n > 0 && isMultiExpr(exprs[n - 1]);
    if (n < count && !spread) {
      fs.emit('LOADNIL', base + n, base + count - 1, 0, 0, 0);
    }
    fs.reset(entry);
  }

  /**
   * Emit a call instruction.
   * opts.dest  : register that must receive the call's function slot and the
   *              call's results (Lua's own OP_CALL convention: results
   *              overwrite the function slot).  `dest` must be a register the
   *              caller reserved, or `fs.top`.
   * opts.mode  : RESULT_DISCARD | n | RESULT_VARIABLE
   * Returns the register holding the first result.
   */
  emitCall(fs, node, opts) {
    const mode = opts.mode === undefined ? 1 : opts.mode;
    const dest = opts.dest === undefined || opts.dest === null ? null : opts.dest;
    const entry = fs.mark();
    const line = node.line;
    const isMethod = !!node.method;
    const args = node.args || [];

    if (mode === RESULT_VARIABLE && dest !== null) {
      this.error('internal error: variable-result call with destination', node);
    }

    let fnReg;
    if (dest !== null) {
      fnReg = dest;
      if (fs.top <= fnReg) fs.reserve(fnReg + 1 - fs.top);
    } else {
      fnReg = fs.reserve(1);
    }

    let selfReg = -1;
    if (isMethod) {
      selfReg = fs.reserve(1);
      this.exprToReg(fs, node.func, selfReg);
      fs.emit('GETIDXK', fnReg, selfReg, this.pool.string(node.method), 0, line);
    } else {
      this.exprToReg(fs, node.func, fnReg);
    }

    const argSlots = isMethod ? args.length + 1 : args.length;
    const base = fs.reserve(argSlots);
    if (isMethod) fs.emit('MOVE', base, selfReg, 0, 0, line);

    let nargs = isMethod ? 1 : 0;
    let variable = false;
    const argBase = isMethod ? base + 1 : base;
    for (let i = 0; i < args.length; i++) {
      const last = i === args.length - 1;
      if (last && isMultiExpr(args[i])) {
        this.exprToVR(fs, args[i]);
        variable = true;
        break;
      }
      this.exprToReg(fs, args[i], argBase + i);
      nargs++;
    }

    const op = variable ? 'CALLE' : 'CALL';
    fs.emit(op, fnReg, nargs, base, mode, line);
    fs.reset(entry);
    return fnReg;
  }

  compileBinOp(fs, node, target) {
    const line = node.line;
    if (node.op === 'and' || node.op === 'or') {
      const entry = fs.mark();
      this.exprToReg(fs, node.left, target);
      const skip = fs.newLabel(node.op === 'and' ? 'and.skip' : 'or.skip');
      fs.emitJumpTo(node.op === 'and' ? 'JMPIFNOT' : 'JMPIF', target, skip, line);
      this.exprToReg(fs, node.right, target);
      fs.placeLabel(skip);
      fs.reset(entry);
      return;
    }
    if (node.op === '..') {
      // Flatten the right-associative concatenation chain.
      const parts = [];
      const collect = (n) => {
        if (n.type === 'BinOp' && n.op === '..') {
          collect(n.left);
          collect(n.right);
        } else {
          parts.push(n);
        }
      };
      collect(node);
      if (parts.length === 1) {
        this.exprToReg(fs, parts[0], target);
        return;
      }
      const entry = fs.mark();
      const base = fs.reserve(parts.length);
      for (let i = 0; i < parts.length; i++) this.exprToReg(fs, parts[i], base + i);
      fs.emit('CONCAT', target, base, base + parts.length - 1, 0, line);
      fs.reset(entry);
      return;
    }
    const OPMAP = {
      '+': 'ADD', '-': 'SUB', '*': 'MUL', '/': 'DIV', '%': 'MOD', '^': 'POW',
      '==': 'EQ', '~=': 'NE', '<': 'LT', '<=': 'LE', '>': 'GT', '>=': 'GE',
    };
    const op = OPMAP[node.op];
    if (!op) this.error(`internal error: unsupported binary operator '${node.op}'`, node);
    const entry = fs.mark();
    const l = fs.reserve(1);
    this.exprToReg(fs, node.left, l);
    const r = fs.reserve(1);
    this.exprToReg(fs, node.right, r);
    fs.emit(op, target, l, r, 0, line);
    fs.reset(entry);
  }

  compileTable(fs, node, target) {
    const line = node.line;
    const entry = fs.mark();
    const dest = target === fs.top ? target : null;
    let t;
    if (dest !== null) {
      t = dest;
      fs.reserve(1);
    } else {
      t = fs.reserve(1);
    }
    fs.emit('NEWTABLE', t, 0, 0, 0, line);

    let arrayIndex = 1; // next positional index
    let batch = 0; // number of pending positional values

    const flush = () => {
      if (batch === 0) return;
      fs.emit('SETLIST', t, arrayIndex, batch, 0, line);
      arrayIndex += batch;
      batch = 0;
      fs.reset(t + 1);
    };

    const fields = node.fields;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      const last = i === fields.length - 1;
      if (f.kind === 'pos') {
        if (last && isMultiExpr(f.value)) {
          flush();
          this.exprToVR(fs, f.value);
          fs.emit('SETLISTV', t, arrayIndex, 0, 0, line);
          continue;
        }
        // ensure the destination slot t+1+batch is reserved
        const slot = t + 1 + batch;
        if (slot >= fs.top) fs.reserve(slot + 1 - fs.top);
        this.exprToReg(fs, f.value, slot);
        batch++;
        if (batch >= 50) flush();
      } else {
        const v = fs.reserve(1);
        if (f.key.type === 'String') {
          const k = this.pool.string(f.key.value);
          this.exprToReg(fs, f.value, v);
          fs.emit('SETIDXK', v, t, k, 0, line);
        } else {
          const kk = fs.reserve(1);
          this.exprToReg(fs, f.key, kk);
          this.exprToReg(fs, f.value, v);
          fs.emit('SETIDX', v, t, kk, 0, line);
        }
        fs.reset(t + 1 + batch);
      }
    }
    flush();
    if (t !== target) fs.emit('MOVE', target, t, 0, 0, line);
    fs.reset(entry);
  }

  compileFunction(fs, node, target) {
    const child = new FuncState(this, fs, {
      name: `${fs.proto.name}->func`,
      line: node.line,
      nparams: node.params.length,
      isVararg: node.isVararg,
    });
    // Bind parameters into fresh cells.
    for (let i = 0; i < node.params.length; i++) {
      child.emit('BOXARG', i, 0, 0, 0, node.line);
      child.activate(node.params[i], i);
    }
    child.enterBlock();
    this.compileBlock(child, node.body);
    child.emit('RETURN', 0, 0, 0, 0, node.line);
    child.leaveBlock();
    child.finishLabels();
    fs.emit('CLOSURE', target, child.proto.id, 0, 0, node.line);
  }
}

function compile(chunk, options) {
  return new Compiler(options).compile(chunk);
}

module.exports = { compile, Compiler, FuncState, ConstPool, isMultiExpr };
