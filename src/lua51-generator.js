'use strict';

/**
 * Studfuscator - Lua 5.1 source generator.
 *
 * Emits canonical Lua 5.1 text from an AST node produced by `parser.js` (or by
 * `luau-transpiler.js`, which only ever builds the same node shapes). The output
 * is deliberately plain: the minifier compiles it next, so this stage only has
 * to be *correct*, not pretty.
 *
 * Correctness rules enforced here:
 *   - Lua 5.1 operator precedence and associativity (parens only where needed)
 *   - multi-value truncation is preserved: calls/`...` in a single-value
 *     position are parenthesised, and only the last field of a table
 *     constructor or the last expression of a list keeps expanding
 *   - `return`/`break` must end their block in Lua 5.1, so a trailing
 *     statement after them is emitted as an unreachable `do ... end` wrapper
 *   - numbers and strings are re-emitted in 5.1 syntax, so Luau-only literals
 *     (binary numerals, `_` separators, hex floats) can never leak through
 */

const { bytesToLuaLiteral } = require('./utils');
const { KEYWORDS } = require('./parser');

const BINPREC = {
  or: 4,
  and: 5,
  '==': 6,
  '~=': 6,
  '<': 6,
  '>': 6,
  '<=': 6,
  '>=': 6,
  '..': 9,
  '+': 10,
  '-': 10,
  '*': 11,
  '/': 11,
  '%': 11,
  '^': 14,
};

const RIGHT_ASSOC = new Set(['..', '^']);
const UNARY_PREC = 12;

/** A plain Lua 5.1 decimal or hex numeral that can be copied verbatim. */
function isPlainLuaNumber(raw) {
  return typeof raw === 'string' &&
    (/^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(raw) || /^0[xX][0-9a-fA-F]+$/.test(raw));
}

function numberToLua51(node) {
  if (isPlainLuaNumber(node.raw)) return node.raw;
  const n = node.value;
  if (typeof n !== 'number' || !isFinite(n)) return '0';
  if (Number.isInteger(n) && Math.abs(n) <= 1e15) {
    return n < 0 ? `(${n})` : String(n);
  }
  const text = String(n);
  return text.startsWith('-') ? `(${text})` : text;
}

/**
 * Emit a Lua 5.1 string literal.
 *
 * Printable ASCII is kept raw so the generated source stays readable; every
 * other byte becomes a three digit decimal escape, which Lua 5.1 accepts and
 * which can never merge with a following digit into a different byte.
 */
function stringLiteral(bytes) {
  let out = '"';
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte === 0x22) out += '\\"';
    else if (byte === 0x5c) out += '\\\\';
    else if (byte === 0x0a) out += '\\n';
    else if (byte >= 0x20 && byte <= 0x7e) out += String.fromCharCode(byte);
    else out += '\\' + String(byte).padStart(3, '0');
  }
  return out + '"';
}

function isIdentifier(name) {
  return typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !KEYWORDS.has(name);
}

class Writer {
  constructor() {
    this.parts = [];
  }

  get text() {
    return this.parts.join('');
  }

  line(indent, text) {
    this.parts.push('  '.repeat(indent) + text + '\n');
  }

  /* ----------------------------- expressions ---------------------------- */

  exprList(exprs) {
    return exprs.map((e) => this.expr(e, 0)).join(', ');
  }

  /** Parenthesise call/vararg results that must collapse to one value. */
  single(node) {
    if (node && (node.type === 'Call' || node.type === 'Vararg')) {
      return '(' + this.expr(node, 0) + ')';
    }
    return this.expr(node, 0);
  }

  /** A value usable as the prefix of a call/index chain. */
  prefix(node) {
    const text = this.expr(node, 0);
    switch (node.type) {
      case 'Name':
      case 'Index':
      case 'Call':
      case 'Paren':
        return text;
      default:
        return '(' + text + ')';
    }
  }

  expr(node, minPrec) {
    switch (node.type) {
      case 'Nil': return 'nil';
      case 'True': return 'true';
      case 'False': return 'false';
      case 'Vararg': return '...';
      case 'Number': return numberToLua51(node);
      case 'String': return stringLiteral(node.value);
      case 'Name': return node.name;
      case 'Function': return this.functionBody(node);
      case 'Paren': return '(' + this.expr(node.expr, 0) + ')';
      case 'Table': return this.table(node);
      case 'Index': {
        const obj = this.prefix(node.obj);
        if (node.keyName && isIdentifier(node.keyName) && node.key && node.key.type === 'String') {
          return obj + '.' + node.keyName;
        }
        return obj + '[' + this.single(node.key) + ']';
      }
      case 'Call': {
        const func = node.method ? node.func : node.func;
        let head;
        if (node.method) {
          head = this.prefix(func) + ':' + node.methodName;
        } else {
          head = this.prefix(func);
        }
        return head + '(' + this.exprList(node.args) + ')';
      }
      case 'UnOp': {
        const prec = UNARY_PREC;
        const inner = this.expr(node.arg, prec);
        // `not x` needs a space to stay a keyword, and `- -x` must not turn
        // into the `--` comment opener.
        const sep = node.op === 'not' || inner.startsWith('-') ? ' ' : '';
        const text = node.op + sep + inner;
        return prec < minPrec ? '(' + text + ')' : text;
      }
      case 'BinOp': {
        const prec = BINPREC[node.op];
        if (!prec) throw new Error(`lua51-generator: unsupported binary operator '${node.op}'`);
        const right = RIGHT_ASSOC.has(node.op);
        const leftText = this.expr(node.left, right ? prec + 1 : prec);
        const rightText = this.expr(node.right, right ? prec : prec + 1);
        const text = `${leftText} ${node.op} ${rightText}`;
        return prec < minPrec ? '(' + text + ')' : text;
      }
      default:
        throw new Error(`lua51-generator: unsupported expression node '${node.type}'`);
    }
  }

  functionBody(node) {
    const params = node.params.slice();
    const names = params.join(', ');
    const list = node.isVararg ? (names ? names + ', ...' : '...') : names;
    const inner = [];
    const start = this.parts;
    this.parts = inner;
    this.block(node.body, 1);
    this.parts = start;
    return 'function(' + list + ')\n' + inner.join('') + 'end';
  }

  table(node) {
    if (!node.fields.length) return '{}';
    const last = node.fields.length - 1;
    const out = [];
    for (let i = 0; i < node.fields.length; i++) {
      const f = node.fields[i];
      if (f.kind === 'pos') {
        out.push(i === last ? this.expr(f.value, 0) : this.single(f.value));
      } else if (f.kind === 'named') {
        out.push((isIdentifier(f.keyName) ? f.keyName : '[' + bytesToLuaLiteral(Buffer.from(f.keyName)) + ']') +
          ' = ' + this.expr(f.value, 0));
      } else {
        out.push('[' + this.single(f.key) + '] = ' + this.expr(f.value, 0));
      }
    }
    return '{' + out.join(', ') + '}';
  }

  /* ----------------------------- statements ----------------------------- */

  block(block, indent) {
    const stats = block.stats;
    for (let i = 0; i < stats.length; i++) {
      const st = stats[i];
      if (!st) continue;
      const terminal = st.type === 'ReturnStatement' || st.type === 'BreakStatement';
      // Lua 5.1 requires return/break to be the last statement of its block.
      if (terminal && i < stats.length - 1) {
        this.stmt(st, indent, true);
      } else {
        this.stmt(st, indent, false);
      }
    }
  }

  stmt(node, indent, wrap) {
    const emit = (text) => this.line(indent, wrap ? `do ${text} end` : text);
    switch (node.type) {
      case 'LocalStatement': {
        const names = node.names.join(', ');
        emit(node.exprs.length ? `local ${names} = ${this.exprList(node.exprs)}` : `local ${names}`);
        return;
      }
      case 'LocalFunctionStatement': {
        emit(`local function ${node.name}${this.functionBody(node.func).slice('function'.length)}`);
        return;
      }
      case 'AssignmentStatement': {
        const targets = node.targets.map((t) => this.prefix(t)).join(', ');
        emit(`${targets} = ${this.exprList(node.exprs)}`);
        return;
      }
      case 'CallStatement':
        emit(this.expr(node.expr, 0));
        return;
      case 'DoStatement':
        this.line(indent, 'do');
        this.block(node.body, indent + 1);
        this.line(indent, 'end');
        return;
      case 'WhileStatement':
        this.line(indent, `while ${this.expr(node.cond, 0)} do`);
        this.block(node.body, indent + 1);
        this.line(indent, 'end');
        return;
      case 'RepeatStatement':
        this.line(indent, 'repeat');
        this.block(node.body, indent + 1);
        this.line(indent, `until ${this.expr(node.cond, 0)}`);
        return;
      case 'NumericForStatement': {
        const step = node.step ? `, ${this.expr(node.step, 0)}` : '';
        this.line(indent, `for ${node.name} = ${this.expr(node.init, 0)}, ${this.expr(node.limit, 0)}${step} do`);
        this.block(node.body, indent + 1);
        this.line(indent, 'end');
        return;
      }
      case 'GenericForStatement':
        this.line(indent, `for ${node.names.join(', ')} in ${this.exprList(node.exprs)} do`);
        this.block(node.body, indent + 1);
        this.line(indent, 'end');
        return;
      case 'IfStatement': {
        node.clauses.forEach((clause, i) => {
          this.line(indent, `${i === 0 ? 'if' : 'elseif'} ${this.expr(clause.cond, 0)} then`);
          this.block(clause.body, indent + 1);
        });
        if (node.elseBody) {
          this.line(indent, 'else');
          this.block(node.elseBody, indent + 1);
        }
        this.line(indent, 'end');
        return;
      }
      case 'ReturnStatement':
        emit(node.exprs.length ? `return ${this.exprList(node.exprs)}` : 'return');
        return;
      case 'BreakStatement':
        emit('break');
        return;
      default:
        throw new Error(`lua51-generator: unsupported statement node '${node.type}'`);
    }
  }
}

/**
 * Generate Lua 5.1 source for a chunk AST.
 *
 * @param {object} chunk `Chunk` node
 * @returns {string} Lua 5.1 text ending with a newline
 */
function generate(chunk) {
  const w = new Writer();
  w.block(chunk.body, 0);
  return w.text;
}

module.exports = { generate, Writer, BINPREC, UNARY_PREC, isIdentifier, numberToLua51 };