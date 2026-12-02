'use strict';

/**
 * Studfuscator - Luau to Lua 5.1 transpiler.
 *
 * Takes the AST produced by `luau-parser.js` and lowers every Luau-only
 * construct to plain Lua 5.1, then emits source through `lua51-generator.js`.
 * Type-only syntax never reaches this stage (the parser drops it), so this
 * module only deals with constructs that change runtime behaviour:
 *
 *   if-expressions        -> immediately invoked function with an if/return
 *   string interpolation  -> a right folded ".." chain over tostring()
 *   compound assignment   -> plain assignment with temporaries for LHS calls
 *   `//` floor division   -> math.floor(a / b)
 *   `continue`            -> `break` plus a one-shot repeat wrapper per loop
 *   generalized iteration -> runtime __iter/table dispatcher
 *
 * Roblox and Luau *runtime* APIs (`game`, `task`, `Instance`, `typeof`, ...)
 * are deliberately left untouched: only syntax is translated here, so a
 * program still needs the runtime that provides those globals.
 */

const { generate } = require('./lua51-generator');
const { parse } = require('./parser');
const { StudError } = require('./utils');

/** Luau compound assignment operator -> Lua 5.1 binary operator. */
const COMPOUND_BINARY = {
  '+': '+',
  '-': '-',
  '*': '*',
  '/': '/',
  '//': '//',
  '%': '%',
  '^': '^',
  '..': '..',
};

/** Global names captured by the injected prelude, so shadowing cannot break them. */
const PRELUDE_CAPTURES = {
  iter: ['next', 'getmetatable', 'type', 'rawget', 'error', 'select'],
};

class Transpiler {
  constructor(options) {
    const opts = options || {};
    this.file = opts.filename || 'luau';
    this.counts = Object.create(null);
    this.helpers = Object.create(null); // key -> generated name
    this.used = new Set();
  }

  bump(kind) {
    this.counts[kind] = (this.counts[kind] || 0) + 1;
  }

  /* ------------------------------- names -------------------------------- */

  collectNames(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) this.collectNames(item);
      return;
    }
    if (typeof node.name === 'string') this.used.add(node.name);
    if (typeof node.keyName === 'string') this.used.add(node.keyName);
    if (typeof node.methodName === 'string') this.used.add(node.methodName);
    if (Array.isArray(node.names)) for (const n of node.names) if (typeof n === 'string') this.used.add(n);
    if (Array.isArray(node.params)) for (const n of node.params) if (typeof n === 'string') this.used.add(n);
    for (const key of Object.keys(node)) {
      const value = node[key];
      if (value && typeof value === 'object') this.collectNames(value);
    }
  }

  /** A name that cannot collide with anything in the source or with itself. */
  fresh(base) {
    let name = base;
    let n = 1;
    while (this.used.has(name)) {
      n++;
      name = `${base}_${n}`;
    }
    this.used.add(name);
    return name;
  }

  helper(key) {
    if (!this.helpers[key]) this.helpers[key] = this.fresh('__sf_' + key);
    return this.helpers[key];
  }

  /* ------------------------------ entry --------------------------------- */

  transpile(chunk) {
    this.collectNames(chunk);
    const ctx = { isVararg: true, loop: null, funcDepth: 0 };
    const body = this.block(chunk.body, ctx);
    const prelude = this.prelude();
    const out = {
      type: 'Chunk',
      body: { type: 'Block', stats: prelude.concat(body.stats) },
    };
    const source = generate(out);
    // Prove the result is Lua 5.1 by re-reading it with the strict grammar.
    // Anything the lowering missed (a Luau-only token) fails right here.
    try {
      parse(source, { filename: this.file, dialect: 'lua' });
    } catch (err) {
      throw new StudError(
        `internal error: transpiled output is not valid Lua 5.1 (${err.message})`,
        { file: this.file, line: err.loc ? err.loc.line : undefined },
      );
    }
    return { source, counts: { ...this.counts }, helpers: { ...this.helpers } };
  }

  /* ------------------------------ blocks -------------------------------- */

  block(block, ctx) {
    const stats = [];
    for (const st of block.stats) {
      if (!st) continue;
      const out = this.stmt(st, ctx);
      if (Array.isArray(out)) stats.push(...out);
      else if (out) stats.push(out);
    }
    return { type: 'Block', stats, line: block.line };
  }

  /* ---------------------------- statements ------------------------------ */

  /** True when the loop body owns a `continue` (nested loops own theirs). */
  hasContinue(block) {
    let found = false;
    const walkBlock = (b) => {
      if (!b || found) return;
      for (const st of b.stats) {
        if (found) return;
        walkStat(st);
      }
    };
    const walkStat = (st) => {
      if (!st || found) return;
      switch (st.type) {
        case 'ContinueStatement':
          found = true;
          return;
        case 'DoStatement':
          walkBlock(st.body);
          return;
        case 'IfStatement':
          for (const clause of st.clauses) walkBlock(clause.body);
          if (st.elseBody) walkBlock(st.elseBody);
          return;
        case 'WhileStatement':
        case 'RepeatStatement':
        case 'NumericForStatement':
        case 'GenericForStatement':
          return; // a nested loop handles its own continue/break
        default:
          return; // functions cannot contain continue/break of an outer loop
      }
    };
    walkBlock(block);
    return found;
  }

  stmt(node, ctx) {
    switch (node.type) {
      case 'LocalStatement':
        return { ...node, exprs: this.exprs(node.exprs, ctx) };
      case 'LocalFunctionStatement':
        return { ...node, func: this.func(node.func, ctx) };
      case 'AssignmentStatement':
        return { ...node, exprs: this.exprs(node.exprs, ctx) };
      case 'CallStatement':
        return { ...node, expr: this.expr(node.expr, ctx) };
      case 'DoStatement':
        return { ...node, body: this.block(node.body, ctx) };
      case 'ReturnStatement':
        return { ...node, exprs: this.exprs(node.exprs, ctx) };
      case 'BreakStatement':
        if (!ctx.loop) return node;
        // Inside a `continue` wrapper a real break must leave the outer loop,
        // so it records the intent and breaks out of the wrapper first.
        return [
          { type: 'AssignmentStatement', targets: [{ type: 'Name', name: ctx.loop.done, line: node.line }], exprs: [{ type: 'True', line: node.line }], line: node.line },
          node,
        ];
      case 'ContinueStatement':
        if (!ctx.loop) {
          throw new StudError("'continue' is not inside a loop", { file: this.file, line: node.line });
        }
        this.bump('continue');
        return { type: 'BreakStatement', line: node.line };
      case 'IfStatement':
        return this.ifStatement(node, ctx);
      case 'WhileStatement':
      case 'RepeatStatement':
      case 'NumericForStatement':
      case 'GenericForStatement':
        return this.loop(node, ctx);
      case 'CompoundAssignStatement':
        return this.compound(node, ctx);
      default:
        throw new StudError(`unsupported Luau statement '${node.type}'`, { file: this.file, line: node.line });
    }
  }

  ifStatement(node, ctx) {
    return {
      ...node,
      clauses: node.clauses.map((clause) => ({
        cond: this.expr(clause.cond, ctx),
        body: this.block(clause.body, ctx),
      })),
      elseBody: node.elseBody ? this.block(node.elseBody, ctx) : null,
    };
  }

  /**
   * Lower one loop, wrapping the body when it contains `continue`.
   *
   * `continue` has no Lua 5.1 equivalent, so the body runs inside a one-shot
   * `repeat ... until true` where `continue` becomes `break`. A real `break`
   * of the same loop sets a flag that is tested right after the wrapper, and
   * a trailing `break` keeps normal fall-through from restarting the body.
   */
  loop(node, ctx) {
    const header = { ...node };
    if (node.type === 'WhileStatement') header.cond = this.expr(node.cond, ctx);
    if (node.type === 'RepeatStatement') header.cond = this.expr(node.cond, ctx);
    if (node.type === 'NumericForStatement') {
      header.init = this.expr(node.init, ctx);
      header.limit = this.expr(node.limit, ctx);
      if (node.step) header.step = this.expr(node.step, ctx);
    }
    let exprs = node.exprs;
    if (node.type === 'GenericForStatement') {
      exprs = this.exprs(node.exprs, ctx);
      if (exprs.length === 1) {
        // Luau decides between the classic iterator protocol and generalized
        // iteration at runtime, so the wrapper keeps both working.
        const iter = this.helper('iter');
        exprs = [{ type: 'Call', func: { type: 'Name', name: iter, line: node.line }, args: exprs, method: false, line: node.line }];
        this.bump('generalized iteration');
      }
    }
    if (!this.hasContinue(node.body)) {
      return { ...header, exprs, body: this.block(node.body, ctx) };
    }
    const done = this.fresh('__sf_done');
    const inner = this.block(node.body, { ...ctx, loop: { done } });
    const last = inner.stats[inner.stats.length - 1];
    const terminal = last && (last.type === 'ReturnStatement' || last.type === 'BreakStatement');
    if (!terminal) inner.stats.push({ type: 'BreakStatement', line: node.line });
    const wrapper = { type: 'RepeatStatement', body: inner, cond: { type: 'True', line: node.line }, line: node.line };
    const leave = {
      type: 'IfStatement',
      clauses: [{ cond: { type: 'Name', name: done, line: node.line }, body: { type: 'Block', stats: [{ type: 'BreakStatement', line: node.line }] } }],
      elseBody: null,
      line: node.line,
    };
    const wrapped = { ...header, exprs, body: { type: 'Block', stats: [wrapper, leave], line: node.line } };
    return {
      type: 'DoStatement',
      line: node.line,
      body: {
        type: 'Block',
        line: node.line,
        stats: [{ type: 'LocalStatement', names: [done], exprs: [{ type: 'False', line: node.line }], line: node.line }, wrapped],
      },
    };
  }

  /**
   * `t[k] += v` -> `t[k] = t[k] + v`, with temporaries so that calls in the
   * target prefix are evaluated exactly once, in Luau's order.
   */
  compound(node, ctx) {
    this.bump('compound assignment');
    const op = COMPOUND_BINARY[node.op];
    if (!op) throw new StudError(`unsupported compound operator '${node.op}'`, { file: this.file, line: node.line });
    const line = node.line;
    const value = this.expr(node.value, ctx);
    const target = node.target;
    const read = () => this.expr(target, ctx);
    const binop = (left) => this.expr({ type: 'BinOp', op, left, right: value, line }, ctx);
    if (target.type === 'Name') {
      return { type: 'AssignmentStatement', targets: [target], exprs: [binop(target)], line };
    }
    if (target.type !== 'Index') {
      throw new StudError(`cannot assign to '${target.type}' with '${node.op}'`, { file: this.file, line });
    }
    const simpleObj = target.obj.type === 'Name';
    const simpleKey = !!target.keyName && target.key && target.key.type === 'String';
    if (simpleObj && simpleKey) {
      return { type: 'AssignmentStatement', targets: [read()], exprs: [binop(read())], line };
    }
    const stats = [];
    let obj = target.obj;
    if (!simpleObj) {
      const tmp = this.fresh('__sf_obj');
      stats.push({ type: 'LocalStatement', names: [tmp], exprs: [this.expr(target.obj, ctx)], line });
      obj = { type: 'Name', name: tmp, line };
    }
    let key = target.key;
    if (!simpleKey) {
      const tmp = this.fresh('__sf_key');
      stats.push({ type: 'LocalStatement', names: [tmp], exprs: [this.expr(target.key, ctx)], line });
      key = { type: 'Name', name: tmp, line };
    }
    const slot = { type: 'Index', obj, key, keyName: simpleKey ? target.keyName : null, line };
    stats.push({ type: 'AssignmentStatement', targets: [slot], exprs: [binop(slot)], line });
    return { type: 'DoStatement', body: { type: 'Block', stats, line }, line };
  }

  /* ---------------------------- expressions ----------------------------- */

  exprs(list, ctx) {
    return list.map((e) => this.expr(e, ctx));
  }

  func(node, ctx) {
    const inner = { isVararg: !!node.isVararg, loop: null, funcDepth: ctx.funcDepth + 1 };
    return { ...node, body: this.block(node.body, inner) };
  }

  expr(node, ctx) {
    switch (node.type) {
      case 'Cast':
        this.bump('type cast');
        return this.expr(node.expr, ctx);
      case 'IfExpr':
        return this.ifExpr(node, ctx);
      case 'InterpString':
        return this.interp(node, ctx);
      case 'BinOp': {
        const left = this.expr(node.left, ctx);
        const right = this.expr(node.right, ctx);
        if (node.op === '//') {
          this.bump('floor division');
          const floor = this.helper('floor');
          return {
            type: 'Call',
            func: { type: 'Name', name: floor, line: node.line },
            args: [{ type: 'BinOp', op: '/', left, right, line: node.line }],
            method: false,
            line: node.line,
          };
        }
        return { ...node, left, right };
      }
      case 'UnOp':
        return { ...node, arg: this.expr(node.arg, ctx) };
      case 'Paren':
        return { ...node, expr: this.expr(node.expr, ctx) };
      case 'Index':
        return {
          ...node,
          obj: this.expr(node.obj, ctx),
          key: node.key ? this.expr(node.key, ctx) : node.key,
        };
      case 'Call':
        return {
          ...node,
          func: this.expr(node.func, ctx),
          args: this.exprs(node.args, ctx),
        };
      case 'Table':
        return {
          ...node,
          fields: node.fields.map((f) => {
            if (f.kind === 'pos') return { ...f, value: this.expr(f.value, ctx) };
            if (f.kind === 'named') return { ...f, value: this.expr(f.value, ctx) };
            return { ...f, key: this.expr(f.key, ctx), value: this.expr(f.value, ctx) };
          }),
        };
      case 'Function':
        this.bump('function');
        return this.func(node, ctx);
      case 'Name':
      case 'Number':
      case 'String':
      case 'Nil':
      case 'True':
      case 'False':
      case 'Vararg':
        return node;
      default:
        throw new StudError(`unsupported Luau expression '${node.type}'`, { file: this.file, line: node.line });
    }
  }

  /**
   * `if c then a else b` as an expression.
   *
   * Lua 5.1 has no conditional expression, and both common substitutes are
   * wrong here: `c and a or b` returns `b` whenever `a` is false or nil, and
   * hoisting the branches into a temporary would evaluate them eagerly even
   * when `c` is false. A one-shot function keeps evaluation lazy in every
   * position; `...` is forwarded so vararg expressions still work.
   */
  ifExpr(node, ctx) {
    this.bump('if expression');
    const inner = { isVararg: ctx.isVararg, loop: null, funcDepth: ctx.funcDepth + 1 };
    const branch = (value) => ({
      type: 'Block',
      line: node.line,
      stats: [{ type: 'ReturnStatement', exprs: [this.expr(value, inner)], line: node.line }],
    });
    const outer = {
      type: 'IfStatement',
      line: node.line,
      clauses: node.clauses.map((clause) => ({ cond: this.expr(clause.cond, ctx), body: branch(clause.value) })),
      elseBody: branch(node.elseValue),
    };
    const fn = {
      type: 'Function',
      params: [],
      isVararg: ctx.isVararg,
      line: node.line,
      body: { type: 'Block', stats: [outer], line: node.line },
    };
    return {
      type: 'Call',
      func: { type: 'Paren', expr: fn, line: node.line },
      args: ctx.isVararg ? [{ type: 'Vararg', line: node.line }] : [],
      method: false,
      line: node.line,
    };
  }

  /**
   * `` `a{x}b` `` -> `string.format("a%sb", x)`.
   *
   * Luau interpolation stringifies values with `tostring`, which is what
   * `%s` does as well, so no explicit conversion is emitted. Literal `%` in
   * the text parts is escaped so it cannot become a format specifier.
   */
  interp(node, ctx) {
    this.bump('string interpolation');
    const line = node.line;
    const pieces = [];
    let text = '';
    for (const part of node.parts) {
      if (part.kind === 'text') {
        text += part.bytes.toString('latin1');
        continue;
      }
      if (text) {
        pieces.push({ type: 'String', value: Buffer.from(text, 'latin1'), line });
        text = '';
      }
      pieces.push({
        type: 'Call',
        func: { type: 'Name', name: this.helper('tostring'), line },
        args: [this.expr(part.expr, ctx)],
        method: false,
        line,
      });
    }
    if (text) pieces.push({ type: 'String', value: Buffer.from(text, 'latin1'), line });
    if (!pieces.length) return { type: 'String', value: Buffer.alloc(0), line };
    if (pieces.length === 1 && pieces[0].type === 'String') return pieces[0];
    // Luau interpolates every value with `tostring`, so nil, booleans and
    // tables all format the same way they would in a `..` chain.  Folding
    // right matches the associativity of `..`, and the generator restores
    // parentheses wherever the surrounding expression needs them.
    let out = pieces[pieces.length - 1];
    for (let i = pieces.length - 2; i >= 0; i--) {
      out = { type: 'BinOp', op: '..', left: pieces[i], right: out, line };
    }
    return out;
  }

  /* ------------------------------ prelude ------------------------------- */

  /**
   * Runtime helpers, emitted once at the top of the file.
   *
   * Globals are captured into locals first: an obfuscated program may shadow
   * `math`, `string` or `next`, and the helpers must keep working anyway.
   */
  prelude() {
    const lines = [];
    if (this.helpers.floor) lines.push(`local ${this.helpers.floor} = math.floor`);
    // Luau string interpolation formats every value with `tostring`; the
    // built-in is captured once so a later global write cannot change it.
    if (this.helpers.tostring) lines.push(`local ${this.helpers.tostring} = tostring`);
    if (this.helpers.iter) {
      const g = {};
      for (const globalName of PRELUDE_CAPTURES.iter) g[globalName] = this.fresh('__sf_' + globalName);
      const captured = PRELUDE_CAPTURES.iter.join(', ');
      lines.push(`local ${this.helpers.iter} = (function()`);
      lines.push(`  local ${PRELUDE_CAPTURES.iter.map((n) => g[n]).join(', ')} = ${captured}`);
      lines.push('  return function(...)');
      lines.push(`    if ${g.select}('#', ...) > 1 then return ... end`);
      lines.push('    local value = ...');
      lines.push(`    local mt = ${g.getmetatable}(value)`);
      lines.push('    local iterate');
      lines.push(`    if ${g.type}(mt) == 'table' then iterate = ${g.rawget}(mt, '__iter') end`);
      lines.push('    if iterate then return iterate(value) end');
      lines.push(`    if ${g.type}(value) == 'table' then return ${g.next}, value, nil end`);
      lines.push(`    ${g.error}('attempt to iterate a non-table value', 2)`);
      lines.push('  end');
      lines.push('end)()');
    }
    if (!lines.length) return [];
    const ast = parse(lines.join('\n') + '\n', { filename: this.file, dialect: 'lua' });
    return ast.body.stats;
  }
}

module.exports = { Transpiler, COMPOUND_BINARY };