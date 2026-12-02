'use strict';

/**
 * Studfuscator - Luau front end.
 *
 * Luau is a superset of Lua 5.1: everything that is valid Lua 5.1 is valid
 * Luau (with two documented exceptions handled by `language-detector.js`).
 * This module therefore *extends* the Lua 5.1 parser instead of duplicating
 * it, adding only the Luau grammar:
 *
 *   - type annotations, type aliases, `export type`, generic type parameters
 *   - type casts (`expr :: T`, a runtime no-op)
 *   - the whole Luau type grammar (unions, intersections, optionals, table,
 *     function, singleton, pack and `typeof` types)
 *   - if-then-else expressions
 *   - compound assignments (`+=`, `-=`, `*=`, `/=`, `//=`, `%=`, `^=`, `..=`)
 *   - `continue`
 *   - generalized iteration (`for k, v in t do`)
 *   - string interpolation (backtick literals)
 *   - function attributes (`@native`, `@checked`, `@deprecated`)
 *   - Luau literal extensions (binary numerals, `_` separators, `\x`, `\u{}`,
 *     `\z` escapes) - those live in the lexer's `luau` dialect.
 *
 * Pure type syntax never reaches the AST: types are parsed, validated and
 * dropped, so nothing can silently survive into the generated Lua 5.1 source.
 * Runtime-affecting syntax is kept as explicit AST nodes and lowered by
 * `luau-transpiler.js`.
 *
 * Anything the parser does not understand raises a StudError with the file and
 * line, so unsupported input fails loudly instead of being mis-compiled.
 */

const { Parser, KEYWORDS } = require('./parser');

/** Luau function attributes built into the language (RFC: attributes). */
const ATTRIBUTES = new Set(['native', 'checked', 'deprecated']);

/** Compound assignment operators (RFC: compound assignment using op= syntax). */
const COMPOUND_OPS = new Set(['+=', '-=', '*=', '/=', '//=', '%=', '^=', '..=']);

/**
 * Tokens that can follow a name and turn `continue` into an ordinary
 * identifier expression instead of a `continue` statement. `continue` is not a
 * keyword in Luau, precisely so that `continue = 1`, `continue()`, `continue.x`
 * and `local continue` keep working.
 */
const NAME_CONTINUATIONS = new Set([
  '(', '{', '.', '[', ':', ',', '=', '+', '-', '*', '/', '//', '%', '^', '..',
  '==', '~=', '<', '>', '<=', '>=', '::', '+=', '-=', '*=', '/=', '//=', '%=',
  '^=', '..=',
]);

/** Recursively rebase the line numbers of a sub-AST parsed out of line context. */
function shiftLines(node, delta) {
  if (delta === 0 || node === null || typeof node !== 'object') return;
  if (Buffer.isBuffer(node)) return;
  if (Array.isArray(node)) {
    for (const item of node) shiftLines(item, delta);
    return;
  }
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (key === 'line' && typeof value === 'number') {
      node.line = value + delta;
    } else if (value && typeof value === 'object') {
      shiftLines(value, delta);
    }
  }
}

class LuauParser extends Parser {
  constructor(source, file, options) {
    super(source, file, { dialect: 'luau' });
    /** Luau-only features seen, mapped to the line where they first appear. */
    this.features = new Map();
    this.featureCounts = new Map();
    this.attributeCount = 0;
    this.typeCount = 0;
  }

  /** Record that the source uses Luau-only syntax (drives language detection). */
  mark(feature, line) {
    if (!this.features.has(feature)) this.features.set(feature, line);
    this.featureCounts.set(feature, (this.featureCounts.get(feature) || 0) + 1);
    this.typeCount++;
  }

  tokAt(offset) {
    return this.tokens[this.pos + (offset || 0)];
  }

  /** Non consuming lookahead: unlike `testSymbol` this never advances. */
  atSymbol(sym) {
    const t = this.tok;
    return t.type === 'symbol' && t.value === sym;
  }

  /* ----------------------------- statements ----------------------------- */

  parseStatement() {
    const t = this.tok;
    if (t.type === 'symbol' && t.value === '@') {
      this.parseAttributes();
      const next = this.tok;
      if (!(next.type === 'keyword' && (next.value === 'function' || next.value === 'local'))) {
        this.errorAt(`function declaration expected after attribute near '${next.value}'`, next);
      }
      return this.parseStatement();
    }
    if (t.type === 'name' && t.value === 'export' && this.isTypeAliasAt(1)) {
      this.pos++;
      return this.parseTypeAlias(true);
    }
    if (t.type === 'name' && t.value === 'type' && this.isTypeAliasAt(0)) {
      return this.parseTypeAlias(false);
    }
    if (t.type === 'name' && t.value === 'const' && this.isConstDeclaration()) {
      return this.parseConst();
    }
    if (t.type === 'name' && t.value === 'continue' && this.isContinueStatement()) {
      this.mark('continue', t.line);
      this.pos++;
      return { type: 'ContinueStatement', line: t.line };
    }
    return super.parseStatement();
  }

  /** `type Name...` where the `type` token sits at `this.pos + offset`. */
  isTypeAliasAt(offset) {
    const name = this.tokAt(offset + 1);
    const after = this.tokAt(offset + 2);
    if (!name || name.type !== 'name') return false;
    return !!after && after.type === 'symbol' && (after.value === '=' || after.value === '<');
  }

  /** `const` is contextual: a declaration only where `local` would be valid. */
  isConstDeclaration() {
    const next = this.tokAt(1);
    if (!next) return false;
    if (next.type === 'name') return true;
    return next.type === 'keyword' && next.value === 'function';
  }

  /** `const name: T = expr` behaves exactly like `local`, minus reassignment. */
  parseConst() {
    const line = this.line;
    this.pos++; // the `const` name token
    this.mark('const-binding', line);
    return this.parseLocalTail(line);
  }

  isContinueStatement() {
    const next = this.tokAt(1);
    if (!next) return false;
    if (next.type === 'eof') return true;
    if (next.type === 'string' || next.type === 'interp') return false;
    if (next.type === 'symbol') return !NAME_CONTINUATIONS.has(next.value);
    return true;
  }

  parseAttributes() {
    while (this.tok.type === 'symbol' && this.tok.value === '@') {
      const line = this.line;
      this.pos++;
      const name = this.checkName();
      if (!ATTRIBUTES.has(name)) {
        this.errorAt(`unknown attribute '@${name}'`, { line });
      }
      this.attributeCount++;
      this.mark('attribute', line);
      if (this.testSymbol('(')) {
        if (!this.testSymbol(')')) {
          this.parseExprList();
          this.expectSymbol(')');
        }
      }
    }
  }

  /** `type Name<T = any, U...> = Type` and `export type ...`. */
  parseTypeAlias(isExport) {
    const line = this.line;
    this.pos++; // the `type` name token
    this.checkName();
    if (this.tok.type === 'symbol' && this.tok.value === '<') this.parseTypeParams();
    this.expectSymbol('=');
    this.parseType();
    this.mark(isExport ? 'exported-type' : 'type-alias', line);
    return null; // type-only declaration: nothing survives to runtime
  }

  parseLocal() {
    const line = this.line;
    this.expectKeyword('local');
    return this.parseLocalTail(line);
  }

  /** The `name: Type = expr` tail shared by `local` and `const`. */
  parseLocalTail(line) {
    if (this.testKeyword('function')) {
      const name = this.checkName();
      const func = this.parseFunctionBody(line, false);
      return { type: 'LocalFunctionStatement', name, func, line };
    }
    const names = [];
    for (;;) {
      names.push(this.checkName());
      if (this.testSymbol(':')) {
        this.parseType();
        this.mark('type-annotation', this.line);
      }
      if (!this.testSymbol(',')) break;
    }
    let exprs = [];
    if (this.testSymbol('=')) exprs = this.parseExprList();
    return { type: 'LocalStatement', names, exprs, line };
  }

  parseFor() {
    const line = this.line;
    this.expectKeyword('for');
    const firstName = this.checkName();
    if (this.testSymbol(':')) {
      this.parseType();
      this.mark('type-annotation', this.line);
    }
    if (this.testSymbol('=')) {
      const init = this.parseExpr();
      this.expectSymbol(',');
      const limit = this.parseExpr();
      let step = null;
      if (this.testSymbol(',')) step = this.parseExpr();
      this.expectKeyword('do');
      const body = this.parseBlock();
      this.expectKeyword('end');
      return { type: 'NumericForStatement', name: firstName, init, limit, step, body, line };
    }
    const names = [firstName];
    for (;;) {
      if (!this.testSymbol(',')) break;
      names.push(this.checkName());
      if (this.testSymbol(':')) {
        this.parseType();
        this.mark('type-annotation', this.line);
      }
    }
    this.expectKeyword('in');
    const exprs = this.parseExprList();
    this.expectKeyword('do');
    const body = this.parseBlock();
    this.expectKeyword('end');
    // Generalized iteration: a single non-call expression iterates the value
    // itself (RFC: generalized iteration). Calls keep the classic protocol.
    const expr = exprs.length === 1 ? exprs[0] : null;
    const generalized = !!expr && expr.type !== 'Call' && expr.type !== 'Vararg';
    if (generalized) this.mark('generalized-iteration', line);
    return { type: 'GenericForStatement', names, exprs, body, generalized, line };
  }

  parseFunctionBody(line, isMethod) {
    if (this.tok.type === 'symbol' && this.tok.value === '<') {
      this.mark('generic-function', this.line);
      this.parseTypeParams();
    }
    const params = [];
    if (isMethod) params.push('self');
    this.expectSymbol('(');
    let isVararg = false;
    if (!this.testSymbol(')')) {
      for (;;) {
        const t = this.tok;
        if (t.type === 'symbol' && t.value === '...') {
          this.pos++;
          isVararg = true;
          if (this.testSymbol(':')) {
            this.parseType();
            this.mark('type-annotation', this.line);
          }
          break;
        }
        if (t.type !== 'name') this.errorAt(`<name> expected near '${t.value}'`, t);
        params.push(t.value);
        this.pos++;
        if (this.testSymbol(':')) {
          this.parseType();
          this.mark('type-annotation', this.line);
        }
        if (!this.testSymbol(',')) break;
      }
      this.expectSymbol(')');
    }
    if (this.testSymbol(':')) {
      this.parseReturnType();
      this.mark('return-type-annotation', this.line);
    }
    const body = this.parseBlock();
    this.expectKeyword('end');
    return { type: 'Function', params, isVararg, body, line };
  }

  parseExprStatement() {
    const line = this.line;
    const first = this.parseSuffixedExpr();
    const t = this.tok;
    if (t.type === 'symbol' && COMPOUND_OPS.has(t.value)) {
      this.pos++;
      if (first.type !== 'Name' && first.type !== 'Index') {
        this.errorAt('cannot assign to this expression', { line });
      }
      const value = this.parseExpr();
      this.mark('compound-assignment', line);
      return {
        type: 'CompoundAssignStatement',
        target: first,
        op: t.value.slice(0, -1),
        value,
        line,
      };
    }
    if (t.type === 'symbol' && (t.value === '=' || t.value === ',')) {
      const targets = [first];
      while (this.testSymbol(',')) targets.push(this.parseSuffixedExpr());
      this.expectSymbol('=');
      const exprs = this.parseExprList();
      for (const target of targets) {
        if (target.type !== 'Name' && target.type !== 'Index') {
          this.errorAt('cannot assign to this expression', { line: target.line });
        }
      }
      return { type: 'AssignmentStatement', targets, exprs, line };
    }
    if (first.type !== 'Call') {
      this.errorAt('syntax error: expression statement must be a function call', { line });
    }
    return { type: 'CallStatement', expr: first, line };
  }

  /* ----------------------------- expressions ---------------------------- */

  parseSimpleExpr() {
    const t = this.tok;
    if (t.type === 'interp') {
      this.pos++;
      return this.buildInterp(t);
    }
    if (t.type === 'keyword' && t.value === 'if') {
      this.mark('if-expression', t.line);
      return this.parseIfExpr();
    }
    let expr = super.parseSimpleExpr();
    while (this.tok.type === 'symbol' && this.tok.value === '::') {
      this.pos++;
      this.mark('type-cast', this.line);
      this.parseType();
      expr = { type: 'Cast', expr, line: expr.line };
    }
    return expr;
  }

  /** `if <expr> then <expr> [elseif <expr> then <expr>]* else <expr>`. */
  parseIfExpr() {
    const line = this.line;
    this.expectKeyword('if');
    const clauses = [];
    const cond = this.parseExpr();
    this.expectKeyword('then');
    clauses.push({ cond, value: this.parseExpr() });
    while (this.tok.type === 'keyword' && this.tok.value === 'elseif') {
      this.pos++;
      const c = this.parseExpr();
      this.expectKeyword('then');
      clauses.push({ cond: c, value: this.parseExpr() });
    }
    if (!this.testKeyword('else')) {
      this.errorAt(`'else' expected near '${this.tok.value}' (an if expression requires an else branch)`);
    }
    const elseValue = this.parseExpr();
    return { type: 'IfExpr', clauses, elseValue, line };
  }

  /** Backtick literal: text chunks plus `{expression}` regions. */
  buildInterp(tok) {
    this.mark('string-interpolation', tok.line);
    const parts = [];
    for (const part of tok.parts) {
      if (part.kind === 'text') {
        parts.push({ kind: 'text', bytes: part.bytes });
        continue;
      }
      // The leading space stops a `#` at the very start of an interpolation
      // (`{#'list'}`) from being read as a shebang line by the lexer.
      const sub = new LuauParser(' ' + part.source, this.file);
      const expr = sub.parseExpr();
      if (sub.tok.type !== 'eof') {
        sub.errorAt(`unexpected symbol near '${sub.tok.value}' in interpolation expression`);
      }
      shiftLines(expr, part.line - 1);
      shiftLines(expr, 0);
      parts.push({ kind: 'expr', expr });
    }
    return { type: 'InterpString', parts, line: tok.line };
  }

  /* -------------------------------- types ------------------------------- */

  /**
   * Luau type grammar. Every production validates structure and then throws
   * the syntax away: types are compile-time only.
   */
  parseType() {
    if (this.tok.type === 'symbol' && (this.tok.value === '|' || this.tok.value === '&')) {
      this.mark('leading-type-separator', this.line);
      this.pos++;
    }
    this.parseTypeIntersection();
    while (this.tok.type === 'symbol' && this.tok.value === '|') {
      this.pos++;
      this.parseTypeIntersection();
    }
  }

  parseTypeIntersection() {
    this.parseTypeSuffix();
    while (this.tok.type === 'symbol' && this.tok.value === '&') {
      this.pos++;
      this.parseTypeSuffix();
    }
  }

  parseTypeSuffix() {
    this.parseTypeSimple();
    while (this.tok.type === 'symbol' && this.tok.value === '?') this.pos++;
    // Variadic type packs written as `T...`.
    if (this.tok.type === 'symbol' && this.tok.value === '...') this.pos++;
  }

  parseTypeSimple() {
    const t = this.tok;
    if (t.type === 'symbol' && t.value === '...') {
      this.pos++;
      if (this.typeStarts()) this.parseType();
      return;
    }
    if (t.type === 'symbol' && t.value === '{') {
      this.parseTableType();
      return;
    }
    if (t.type === 'symbol' && t.value === '(') {
      // Function type, or a parenthesised type list.
      this.pos++;
      if (!this.atSymbol(')')) {
        for (;;) {
          if (this.tok.type === 'name' && this.tokAt(1) && this.tokAt(1).type === 'symbol' && this.tokAt(1).value === ':') {
            this.pos += 2;
            this.parseType();
          } else {
            this.parseTypeOrPack();
          }
          if (!this.testSymbol(',')) break;
        }
      }
      this.expectSymbol(')');
      if (this.tok.type === 'symbol' && this.tok.value === '->') {
        this.pos++;
        this.parseReturnType();
      }
      return;
    }
    if (t.type === 'symbol' && t.value === '<') {
      // Generic function type: `<T>(T) -> T`.
      this.parseTypeParams();
      this.parseTypeSimple();
      return;
    }
    if (t.type === 'string') {
      this.pos++;
      return;
    }
    if (t.type === 'keyword' && (t.value === 'nil' || t.value === 'true' || t.value === 'false')) {
      this.pos++;
      return;
    }
    if (t.type === 'name') {
      this.pos++;
      if (t.value === 'typeof' && this.testSymbol('(')) {
        // `typeof(expr)` does not evaluate its argument at runtime.
        if (!this.testSymbol(')')) {
          this.parseExpr();
          this.expectSymbol(')');
        }
        return;
      }
      while (this.testSymbol('.')) this.checkName();
      if (this.tok.type === 'symbol' && this.tok.value === '<') this.parseTypeArgs();
      return;
    }
    this.errorAt(`type expected near '${t.value}'`, t);
  }

  /** One type, possibly a variadic pack (`...T`). */
  parseTypeOrPack() {
    this.parseType();
  }

  typeStarts() {
    const t = this.tok;
    if (t.type === 'name' || t.type === 'string') return true;
    if (t.type === 'keyword' && (t.value === 'nil' || t.value === 'true' || t.value === 'false')) return true;
    if (t.type === 'symbol') {
      return t.value === '{' || t.value === '(' || t.value === '<' || t.value === '...';
    }
    return false;
  }

  parseTypeArgs() {
    this.expectSymbol('<');
    for (;;) {
      if (this.tok.type === 'symbol' && this.tok.value === '>') break;
      this.parseTypeOrPack();
      if (!this.testSymbol(',')) break;
    }
    this.expectTypeClose();
  }

  parseTypeParams() {
    this.expectSymbol('<');
    for (;;) {
      if (this.tok.type === 'symbol' && this.tok.value === '>') break;
      if (this.tok.type === 'symbol' && this.tok.value === '...') {
        this.pos++;
        break;
      }
      this.checkName();
      if (this.tok.type === 'symbol' && this.tok.value === '...') this.pos++;
      if (this.testSymbol('=')) this.parseType();
      if (!this.testSymbol(',')) break;
    }
    this.expectTypeClose();
  }

  /** `>)` split: Luau re-splits `>=` and `>>` in type position. */
  expectTypeClose() {
    const t = this.tok;
    if (t.type === 'symbol' && t.value === '>') {
      this.pos++;
      return;
    }
    if (t.type === 'symbol' && (t.value === '>=' || t.value === '>>')) {
      const rest = t.value.slice(1);
      this.tokens[this.pos] = {
        type: 'symbol',
        value: rest,
        line: t.line,
        s: (typeof t.s === 'number' ? t.s : 0) + 1,
        e: t.e,
      };
      return;
    }
    this.errorAt(`'>' expected near '${t.value}'`, t);
  }

  parseReturnType() {
    // `-> () -> number` is a function type, `-> (number, string)` is a pack:
    // parseTypeSimple already tells the two apart, so there is nothing extra
    // to do for a parenthesised return type.
    this.parseTypeOrPack();
  }

  parseTableType() {
    this.expectSymbol('{');
    while (!(this.tok.type === 'symbol' && this.tok.value === '}')) {
      if (this.tok.type === 'eof') this.errorAt("'}' expected");
      if (this.tok.type === 'symbol' && this.tok.value === '[') {
        this.pos++;
        this.parseType();
        this.expectSymbol(']');
        this.expectSymbol(':');
        this.parseType();
      } else if ((this.tok.type === 'name' || this.tok.type === 'string') &&
                 this.tokAt(1) && this.tokAt(1).type === 'symbol' && this.tokAt(1).value === ':') {
        this.pos += 2;
        this.parseType();
      } else {
        this.parseTypeOrPack();
      }
      if (this.testSymbol(',') || this.testSymbol(';')) continue;
      break;
    }
    this.expectSymbol('}');
  }
}

/**
 * Parse Luau source.
 *
 * @param {string} source
 * @param {string|object} [options] file name, or `{ filename }`
 * @returns {{ast: object, features: Array<{feature: string, line: number}>,
 *   attributeCount: number, typeCount: number}}
 */
function parseLuau(source, options) {
  const file = typeof options === 'string' ? options : (options && options.filename) || '<input>';
  const parser = new LuauParser(source, file);
  const ast = parser.parseChunk();
  return {
    ast,
    features: Array.from(parser.features, ([feature, line]) => ({
      feature,
      line,
      count: parser.featureCounts.get(feature) || 1,
    })),
    attributeCount: parser.attributeCount,
    typeCount: parser.typeCount,
  };
}

module.exports = {
  LuauParser,
  parseLuau,
  ATTRIBUTES,
  COMPOUND_OPS,
  KEYWORDS,
};
