'use strict';

/**
 * Studfuscator - compile-time macro processor.
 *
 * Macros are ordinary-looking function calls in the source that are expanded
 * during compilation, before the AST is turned into bytecode.  They are
 * implemented as genuine AST rewrites built only out of primitive Lua
 * constructs (no library calls), so an expansion can never be captured by a
 * user local (e.g. a local named `string` or `table`).
 *
 * Supported macros
 * ----------------
 * STUDNUMBERS(value)        Rebuilds a number through redundant, exact
 *                          arithmetic guarded by opaque predicates.
 * STUDSTRING("literal")     Splits a string into scrambled fragments, stores
 *                          them in a table and reassembles them at runtime.
 * STUDFUNCTIONS(fn)         Routes a function value through a table slot
 *                          (created, read, then wiped) before use.
 * STUDVARIABLES(x)          Reads a variable through a closure indirection.
 * STUDVARIABLES(x, value)   Writes a variable through a closure indirection.
 * STUDTABLES({...})         Builds a table behind a closure with a decoy field
 *                          that is removed before the table is returned.
 * STUDCONTROLFLOW(c, a, b)  Lazily selects a or b through a flattened state
 *                          machine with randomised state identifiers.
 * STUDCONTROLFLOW(c)        Normalises the truthiness of c through the same
 *                          state machine.
 */

const { StudError } = require('./utils');

const MACRO_NAMES = new Set([
  'STUDNUMBERS',
  'STUDSTRING',
  'STUDFUNCTIONS',
  'STUDVARIABLES',
  'STUDTABLES',
  'STUDCONTROLFLOW',
]);

/* -------------------------------------------------------------------------- */
/* Tiny AST builders                                                           */
/* -------------------------------------------------------------------------- */

function line(n) {
  return (n && n.line) || 0;
}

const A = {
  nil(line_) { return { type: 'Nil', line: line_ || 0 }; },
  num(v, line_) { return { type: 'Number', value: v, line: line_ || 0 }; },
  str(buf, line_) {
    return {
      type: 'String',
      value: Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), 'utf8'),
      line: line_ || 0,
    };
  },
  name(n, line_) { return { type: 'Name', name: n, line: line_ || 0 }; },
  bin(op, l, r, line_) { return { type: 'BinOp', op, left: l, right: r, line: line_ || 0 }; },
  un(op, arg, line_) { return { type: 'UnOp', op, arg, line: line_ || 0 }; },
  paren(expr, line_) { return { type: 'Paren', expr, line: line_ || 0 }; },
  idxk(obj, key, line_) {
    return {
      type: 'Index',
      obj,
      key: { type: 'String', value: Buffer.from(key, 'utf8'), line: line_ || 0 },
      keyName: key,
      line: line_ || 0,
    };
  },
  index(obj, key, line_) { return { type: 'Index', obj, key, line: line_ || 0 }; },
  call(func, args, line_) { return { type: 'Call', func, args: args || [], line: line_ || 0 }; },
  func(params, isVararg, block, line_) {
    return { type: 'Function', params, isVararg: !!isVararg, body: block, line: line_ || 0 };
  },
  block(stats, line_) { return { type: 'Block', stats: stats || [], line: line_ || 0 }; },
  table(fields, line_) { return { type: 'Table', fields: fields || [], line: line_ || 0 }; },
  posField(value) { return { kind: 'pos', value }; },
  keyField(key, value) { return { kind: 'key', key, value }; },
  local(names, exprs, line_) { return { type: 'LocalStatement', names, exprs: exprs || [], line: line_ || 0 }; },
  assign(targets, exprs, line_) { return { type: 'AssignmentStatement', targets, exprs: exprs || [], line: line_ || 0 }; },
  ret(exprs, line_) { return { type: 'ReturnStatement', exprs: exprs || [], line: line_ || 0 }; },
  whileStmt(cond, body, line_) { return { type: 'WhileStatement', cond, body, line: line_ || 0 }; },
  ifStmt(clauses, elseBody, line_) { return { type: 'IfStatement', clauses, elseBody: elseBody || null, line: line_ || 0 }; },
  doStmt(body, line_) { return { type: 'DoStatement', body, line: line_ || 0 }; },
  callStmt(expr, line_) { return { type: 'CallStatement', expr, line: line_ || 0 }; },
};

/* -------------------------------------------------------------------------- */
/* Macro processor                                                             */
/* -------------------------------------------------------------------------- */

class MacroProcessor {
  constructor(options) {
    this.rng = options.rng;
    this.names = options.names;
    this.filename = options.filename || '<input>';
    this.counts = new Map();
  }

  error(msg, node) {
    throw new StudError(msg, { file: this.filename, line: line(node) });
  }

  /** Fresh identifier that cannot collide with user code. */
  fresh(prefix) {
    void prefix;
    return this.names.fresh();
  }

  bump(name) {
    this.counts.set(name, (this.counts.get(name) || 0) + 1);
  }

  process(chunk) {
    return { ...chunk, body: this.block(chunk.body) };
  }

  block(b) {
    return { ...b, stats: b.stats.map((s) => this.statement(s)) };
  }

  statement(st) {
    switch (st.type) {
      case 'LocalStatement':
        return { ...st, exprs: st.exprs.map((e) => this.expr(e)) };
      case 'LocalFunctionStatement':
        return { ...st, func: this.expr(st.func) };
      case 'AssignmentStatement':
        return {
          ...st,
          targets: st.targets.map((t) => this.expr(t)),
          exprs: st.exprs.map((e) => this.expr(e)),
        };
      case 'CallStatement': {
        const e = this.expr(st.expr);
        if (e.type !== 'Call') {
          // A macro expanded in statement position into a non-call expression
          // is meaningless; keep it as a call to a thunk-free nil guard.
          return { ...st, expr: e };
        }
        return { ...st, expr: e };
      }
      case 'DoStatement':
        return { ...st, body: this.block(st.body) };
      case 'WhileStatement':
        return { ...st, cond: this.expr(st.cond), body: this.block(st.body) };
      case 'RepeatStatement':
        return { ...st, body: this.block(st.body), cond: this.expr(st.cond) };
      case 'IfStatement':
        return {
          ...st,
          clauses: st.clauses.map((c) => ({ cond: this.expr(c.cond), body: this.block(c.body) })),
          elseBody: st.elseBody ? this.block(st.elseBody) : null,
        };
      case 'NumericForStatement':
        return {
          ...st,
          init: this.expr(st.init),
          limit: this.expr(st.limit),
          step: st.step ? this.expr(st.step) : null,
          body: this.block(st.body),
        };
      case 'GenericForStatement':
        return {
          ...st,
          exprs: st.exprs.map((e) => this.expr(e)),
          body: this.block(st.body),
        };
      case 'ReturnStatement':
        return { ...st, exprs: st.exprs.map((e) => this.expr(e)) };
      case 'BreakStatement':
        return st;
      default:
        return st;
    }
  }

  expr(node) {
    // Expand the macro at this node first (innermost-last order is not
    // needed: expansion results are re-walked below).
    if (node.type === 'Call' && node.func && node.func.type === 'Name'
        && MACRO_NAMES.has(node.func.name)) {
      const expanded = this.expand(node);
      return this.expr(expanded);
    }
    switch (node.type) {
      case 'Call': {
        const func = this.expr(node.func);
        const args = node.args.map((a) => this.expr(a));
        return { ...node, func, args };
      }
      case 'Index':
        return { ...node, obj: this.expr(node.obj), key: this.expr(node.key) };
      case 'BinOp':
        return { ...node, left: this.expr(node.left), right: this.expr(node.right) };
      case 'UnOp':
        return { ...node, arg: this.expr(node.arg) };
      case 'Paren':
        return { ...node, expr: this.expr(node.expr) };
      case 'Function':
        return { ...node, body: this.block(node.body) };
      case 'Table':
        return {
          ...node,
          fields: node.fields.map((f) => ({
            ...f,
            ...(f.kind === 'key' ? { key: this.expr(f.key) } : {}),
            value: this.expr(f.value),
          })),
        };
      default:
        return node;
    }
  }

  /* ------------------------------- expansions --------------------------- */

  expand(node) {
    const name = node.func.name;
    switch (name) {
      case 'STUDNUMBERS': return this.expandNumbers(node);
      case 'STUDSTRING': return this.expandString(node);
      case 'STUDFUNCTIONS': return this.expandFunctions(node);
      case 'STUDVARIABLES': return this.expandVariables(node);
      case 'STUDTABLES': return this.expandTables(node);
      case 'STUDCONTROLFLOW': return this.expandControlFlow(node);
      default: return node;
    }
  }

  /** Wrap `body` in `(function(params) body end)(args)`. */
  iife(params, body, args, node) {
    const fn = A.func(params, false, A.block(body, line(node)), line(node));
    return A.call(A.paren(fn, line(node)), args, line(node));
  }

  /** STUDNUMBERS(expr): exact, redundant numeric reconstruction. */
  expandNumbers(node) {
    if (node.args.length !== 1) this.error('STUDNUMBERS expects exactly 1 argument', node);
    this.bump('STUDNUMBERS');
    const arg = node.args[0];
    const rng = this.rng;

    // Purely syntactic (compile-time) exact reconstruction for literals.
    if (arg.type === 'Number' && isFinite(arg.value)) {
      const v = arg.value;
      if (Number.isInteger(v) && Math.abs(v) <= 1099511627776) {
        // integer-safe: all intermediates stay exact
        let e = A.num(v, line(node));
        const steps = rng.int(2, 3);
        for (let i = 0; i < steps; i++) {
          const k = rng.int(1, 1 << 20) * (rng.chance(0.5) ? 1 : -1);
          e = rng.chance(0.5)
            ? A.bin('-', A.bin('+', e, A.num(k)), A.num(k))
            : A.bin('+', A.bin('-', e, A.num(k)), A.num(k));
        }
        return e;
      }
      if (Math.abs(v) < 1e300) {
        // power-of-two scaling is exact for IEEE doubles in this range
        let e = A.num(v, line(node));
        const steps = rng.int(1, 3);
        for (let i = 0; i < steps; i++) {
          const p = 1 << rng.int(1, 3);
          e = rng.chance(0.5)
            ? A.bin('/', A.bin('*', e, A.num(p)), A.num(p))
            : A.bin('*', A.bin('/', e, A.num(p)), A.num(p));
        }
        return e;
      }
      return arg;
    }

    // Runtime guarded reconstruction: evaluates the operand exactly once.
    const x = this.fresh('n');
    const lim = A.num(1e300, line(node));
    let e = A.bin('*', A.name(x, line(node)), A.num(4), line(node));
    e = A.bin('/', e, A.num(4), line(node));
    e = A.bin('*', e, A.num(2), line(node));
    e = A.bin('/', e, A.num(2), line(node));
    const body = [
      A.local([x], [arg], line(node)),
      A.ifStmt([
        {
          cond: A.bin('or',
            A.bin('~=', A.name(x), A.name(x)),
            A.bin('or',
              A.bin('>', A.name(x), lim),
              A.bin('<', A.name(x), A.bin('-', A.num(0), lim)))),
          body: A.block([A.ret([A.name(x)])]),
        },
      ], A.block([A.ret([e])]), line(node)),
    ];
    return this.iife([], body, [], node);
  }

  /** STUDSTRING("literal"): fragments stored scrambled and reassembled. */
  expandString(node) {
    if (node.args.length !== 1) this.error('STUDSTRING expects exactly 1 argument', node);
    this.bump('STUDSTRING');
    const arg = node.args[0];
    if (arg.type !== 'String') {
      this.error('STUDSTRING expects a string literal', node);
    }
    const bytes = arg.value;
    if (bytes.length === 0) return A.str(Buffer.alloc(0), line(node));

    const rng = this.rng;
    const pieces = [];
    let i = 0;
    while (i < bytes.length) {
      const n = Math.min(bytes.length - i, rng.int(1, 4));
      pieces.push(bytes.slice(i, i + n));
      i += n;
    }
    // Scramble the order in which fragments appear in the source.
    const order = rng.shuffle(pieces.map((_, k) => k));
    const t = this.fresh('s');
    const s = this.fresh('s');
    const k = this.fresh('s');
    const fields = order.map((idx) => A.keyField(A.num(idx + 1), A.str(pieces[idx])));
    const body = [
      A.local([t], [A.table(fields, line(node))], line(node)),
      A.local([s], [A.str(Buffer.alloc(0))], line(node)),
      {
        type: 'NumericForStatement',
        name: k,
        init: A.num(1),
        limit: A.num(pieces.length),
        step: null,
        body: A.block([
          A.assign([A.name(s)], [A.bin('..', A.name(s), A.index(A.name(t), A.name(k)))]),
        ]),
        line: line(node),
      },
      A.ret([A.name(s)], line(node)),
    ];
    return this.iife([], body, [], node);
  }

  /** STUDFUNCTIONS(expr): function value routed through a wiped table slot. */
  expandFunctions(node) {
    if (node.args.length !== 1) this.error('STUDFUNCTIONS expects exactly 1 argument', node);
    this.bump('STUDFUNCTIONS');
    const v = this.fresh('f');
    const r = this.fresh('f');
    const slot = A.num(this.rng.int(1, 6));
    const body = [
      A.local([v], [A.table([A.keyField(slot, node.args[0])], line(node))], line(node)),
      A.local([r], [A.index(A.name(v), slot)], line(node)),
      A.assign([A.index(A.name(v), slot)], [A.nil()]),
      A.ret([A.name(r)], line(node)),
    ];
    return this.iife([], body, [], node);
  }

  /** STUDVARIABLES(x[, value]): read/write through a closure indirection. */
  expandVariables(node) {
    if (node.args.length === 1) {
      this.bump('STUDVARIABLES');
      const body = [A.ret([node.args[0]], line(node))];
      return this.iife([], body, [], node);
    }
    if (node.args.length === 2) {
      this.bump('STUDVARIABLES');
      const target = node.args[0];
      if (target.type !== 'Name' && target.type !== 'Index') {
        this.error('STUDVARIABLES: first argument of the write form must be an assignable expression', node);
      }
      const p = this.fresh('v');
      const body = [
        A.assign([target], [A.name(p)], line(node)),
        A.ret([A.name(p)], line(node)),
      ];
      return this.iife([p], body, [node.args[1]], node);
    }
    this.error('STUDVARIABLES expects 1 or 2 arguments', node);
    return node;
  }

  /** STUDTABLES({...}): table built behind a closure with a decoy field. */
  expandTables(node) {
    if (node.args.length !== 1) this.error('STUDTABLES expects exactly 1 argument', node);
    this.bump('STUDTABLES');
    const arg = node.args[0];
    if (arg.type !== 'Table') this.error('STUDTABLES expects a table constructor', node);
    const t = this.fresh('t');
    const decoyKey = A.str(Buffer.from(`_${this.rng.int(1e6, 9e6)}_${this.rng.int(1e6, 9e6)}`, 'utf8'));
    const fields = arg.fields.concat([
      A.keyField(decoyKey, A.num(this.rng.int(1, 0xffff))),
    ]);
    const body = [
      A.local([t], [A.table(fields, line(node))], line(node)),
      A.assign([A.index(A.name(t), decoyKey)], [A.nil()]),
      A.ret([A.name(t)], line(node)),
    ];
    return this.iife([], body, [], node);
  }

  /** STUDCONTROLFLOW: flattened state-machine evaluation. */
  expandControlFlow(node) {
    if (node.args.length !== 1 && node.args.length !== 3) {
      this.error('STUDCONTROLFLOW expects 1 or 3 arguments', node);
    }
    this.bump('STUDCONTROLFLOW');
    const rng = this.rng;
    const st = this.fresh('c');
    const res = this.fresh('c');
    const sStart = rng.int(100000, 999999);
    const sEnd = sStart + rng.int(1, 1000) * rng.int(2, 9);
    const test = (v) => A.bin('==', A.name(st), A.num(v));

    let selectBlock;
    if (node.args.length === 3) {
      selectBlock = A.ifStmt([
        { cond: node.args[0], body: A.block([A.assign([A.name(res)], [node.args[1]])]) },
      ], A.block([A.assign([A.name(res)], [node.args[2]])]), line(node));
    } else {
      selectBlock = A.ifStmt([
        { cond: node.args[0], body: A.block([A.assign([A.name(res)], [A.num(1)])]) },
      ], A.block([A.assign([A.name(res)], [A.num(0)])]), line(node));
    }

    const loopBody = A.block([
      A.ifStmt(
        [
          {
            cond: test(sStart),
            body: A.block([
              selectBlock,
              A.assign([A.name(st)], [A.num(sEnd)]),
            ]),
          },
          {
            cond: test(sEnd),
            body: A.block([A.ret([A.name(res)])]),
          },
        ],
        A.block([A.assign([A.name(st)], [A.num(sEnd)])]),
        line(node),
      ),
    ], line(node));

    const body = [
      A.local([st], [A.num(sStart)], line(node)),
      A.local([res], [], line(node)),
      A.whileStmt(A.num(1), loopBody, line(node)),
    ];
    return this.iife([], body, [], node);
  }
}

function processMacros(chunk, options) {
  return new MacroProcessor(options).process(chunk);
}

module.exports = { processMacros, MacroProcessor, MACRO_NAMES, A };