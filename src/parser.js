'use strict';

/**
 * Studfuscator - Lua 5.1 lexer and recursive-descent parser.
 *
 * Produces a fully structured AST (no regex parsing anywhere). The grammar
 * implemented is the complete Lua 5.1 grammar including long strings/comments,
 * hexadecimal numerals, all escape sequences, method definitions, varargs,
 * multiple assignment, and the full operator precedence table.
 *
 * Syntax introduced by Lua 5.2+ (goto/labels, bitwise operators, floor
 * division, \z and \u{} escapes) is detected and reported as an explicit
 * diagnostic instead of being silently mis-compiled.
 */

const { StudError } = require('./utils');

const KEYWORDS = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function',
  'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then',
  'true', 'until', 'while',
]);

const BINOPS = {
  '+': { prec: 10, right: false },
  '-': { prec: 10, right: false },
  '*': { prec: 11, right: false },
  '/': { prec: 11, right: false },
  '%': { prec: 11, right: false },
  // Floor division exists in Luau only; the Lua 5.1 lexer already rejects the
  // token, so accepting it here cannot widen the 5.1 grammar.
  '//': { prec: 11, right: false },
  '^': { prec: 14, right: true },
  '..': { prec: 9, right: true },
  '==': { prec: 6, right: false },
  '~=': { prec: 6, right: false },
  '<': { prec: 6, right: false },
  '>': { prec: 6, right: false },
  '<=': { prec: 6, right: false },
  '>=': { prec: 6, right: false },
  and: { prec: 5, right: false },
  or: { prec: 4, right: false },
};

const UNARY_PREC = 12;

/* -------------------------------------------------------------------------- */
/* Lexer                                                                       */
/* -------------------------------------------------------------------------- */

class Lexer {
  /**
   * @param {string} source
   * @param {string} [file]
   * @param {object} [options] `{ dialect: 'lua' | 'luau' }`; the Luau dialect
   *   accepts the Luau keyword/operator set (`::`, `//`, compound assignment,
   *   backtick interpolation, `->`, `?`, `@`) and the Luau literal extensions
   *   (binary numbers, `_` separators, `\x`, `\u{}`, `\z` escapes).
   */
  constructor(source, file, options) {
    this.src = source;
    this.file = file || '<input>';
    this.dialect = (options && options.dialect) || 'lua';
    this.luau = this.dialect === 'luau';
    this.pos = 0;
    this.line = 1;
    this.tokens = [];
  }

  error(msg, line) {
    throw new StudError(msg, { file: this.file, line: line || this.line });
  }

  peek(off) {
    return this.src[this.pos + (off || 0)];
  }

  /** Record the source span of a token (used by the syntax-aware minifier). */
  pushToken(tok) {
    tok.s = this.tokStart;
    // Symbols are pushed before the cursor advances, so fall back to the token
    // text length; names, numbers and strings already consumed their span.
    tok.e = this.pos > tok.s ? this.pos : tok.s + String(tok.value).length;
    this.tokens.push(tok);
    return tok;
  }

  isDigit(ch) {
    return ch >= '0' && ch <= '9';
  }

  isAlpha(ch) {
    return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
  }

  isAlnum(ch) {
    return this.isAlpha(ch) || this.isDigit(ch);
  }

  /** Try to read a long bracket [[ ... ]] / [==[ ... ]==]; returns null if absent. */
  readLongBracket() {
    const startLine = this.line;
    if (this.peek() !== '[') return null;
    let i = this.pos + 1;
    let level = 0;
    while (this.src[i] === '=') {
      level++;
      i++;
    }
    if (this.src[i] !== '[') return null;
    i++;
    // Skip an immediate newline.
    if (this.src[i] === '\r') {
      i++;
      if (this.src[i] === '\n') i++;
      this.line++;
    } else if (this.src[i] === '\n') {
      i++;
      if (this.src[i] === '\r') i++;
      this.line++;
    }
    const close = ']' + '='.repeat(level) + ']';
    const end = this.src.indexOf(close, i);
    if (end === -1) this.error('unfinished long string/comment', startLine);
    const raw = this.src.slice(i, end);
    // Count newlines.
    for (let k = 0; k < raw.length; k++) {
      if (raw[k] === '\n') this.line++;
    }
    this.pos = end + close.length;
    return raw;
  }

  /**
   * Scan a quoted literal up to one of `terminators`.
   *
   * Shared by ordinary strings, long-form chunks of a backtick interpolation
   * literal and the Luau escape extensions, so every dialect decodes bytes
   * through exactly one code path.
   *
   * `from` overrides the start offset (text chunks of an interpolation
   * literal have no opening delimiter of their own). `allowNewlines` keeps raw
   * newlines, which Luau interpolation literals permit.
   *
   * @returns {{bytes: Buffer, terminated: string}}
   */
  scanQuoted(terminators, startLine, from, allowNewlines) {
    let i = from === undefined ? this.pos + 1 : from;
    const out = [];
    for (;;) {
      if (i >= this.src.length) this.error('unfinished string', startLine);
      const ch = this.src[i];
      if (terminators.includes(ch)) {
        i++;
        this.pos = i;
        return { bytes: Buffer.from(out), terminated: ch };
      }
      if (ch === '\n') {
        if (!allowNewlines) this.error('unfinished string', startLine);
        out.push(10);
        this.line++;
        i++;
        continue;
      }
      if (ch === '\\') {
        const esc = this.src[i + 1];
        i += 2;
        switch (esc) {
          case 'a': out.push(7); break;
          case 'b': out.push(8); break;
          case 'f': out.push(12); break;
          case 'n': out.push(10); break;
          case 'r': out.push(13); break;
          case 't': out.push(9); break;
          case 'v': out.push(11); break;
          case '\\': out.push(92); break;
          case '"': out.push(34); break;
          case "'": out.push(39); break;
          case '\n': out.push(10); this.line++; break;
          case '\r':
            out.push(10);
            this.line++;
            if (this.src[i] === '\n') i++;
            break;
          // Lua 5.1 has no \xNN escape: "\x41" is the four byte string
          // "x41", because unknown escapes keep the escaped character.
          case 'z':
            if (this.luau) {
              // Luau (Lua 5.3 semantics): skip all following whitespace.
              while (i < this.src.length && /\s/.test(this.src[i])) {
                if (this.src[i] === '\n') this.line++;
                i++;
              }
              break;
            }
            this.error("\\z escapes require Lua 5.2; the Studfuscator VM targets Lua 5.1", this.line);
            break;
          case 'x':
            if (this.luau) {
              const hex = this.src.substr(i, 2);
              if (!/^[0-9a-fA-F]{2}$/.test(hex)) this.error('hexadecimal digit expected', this.line);
              out.push(parseInt(hex, 16));
              i += 2;
              break;
            }
            out.push(esc.charCodeAt(0));
            break;
          case 'u':
            if (this.luau && this.src[i] === '{') {
              const close = this.src.indexOf('}', i + 1);
              if (close === -1) this.error('missing \'}\'', this.line);
              const digits = this.src.slice(i + 1, close);
              if (!/^[0-9a-fA-F]+$/.test(digits)) this.error('hexadecimal digit expected', this.line);
              const code = parseInt(digits, 16);
              if (code > 0x7fffffff) this.error('value out of range', this.line);
              // Encode the code point as UTF-8, exactly like a literal.
              if (code < 0x80) out.push(code);
              else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
              else if (code < 0x10000) {
                out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
              } else {
                out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f),
                  0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
              }
              i = close + 1;
              break;
            }
            this.error("\\u{} escapes require Lua 5.3; the Studfuscator VM targets Lua 5.1", this.line);
            break;
          default: {
            if (this.isDigit(esc)) {
              let num = '';
              let k = i - 1;
              while (num.length < 3 && this.isDigit(this.src[k])) {
                num += this.src[k];
                k++;
              }
              i = k;
              const val = parseInt(num, 10);
              if (val > 255) this.error('decimal escape too large', this.line);
              out.push(val);
            } else {
              // 5.1 rule: an unknown escape denotes the character itself.
              out.push(esc.charCodeAt(0));
            }
          }
        }
        continue;
      }
      const code = this.src.codePointAt(i);
      if (code > 0xffff) {
        i += 2;
      } else {
        i += 1;
      }
      // Encode as UTF-8 bytes (Lua strings are byte strings).
      if (code < 0x80) out.push(code);
      else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      else if (code < 0x10000) {
        out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      } else {
        out.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f),
        );
      }
    }
    this.pos = i;
    return Buffer.from(out);
  }

  /** Read a single/double quoted string literal (all dialects). */
  readString(quote) {
    const startLine = this.line;
    return this.scanQuoted([quote], startLine).bytes;
  }

  /**
   * Read a Luau backtick interpolation literal.
   *
   * The literal is split into text chunks and `{expression}` regions; the
   * expression source is kept verbatim (with its line) so the parser can
   * recursively parse it. Returned as `{ type: 'interp', parts }`.
   */
  readInterp() {
    const startLine = this.line;
    const parts = [];
    for (;;) {
      const chunk = this.scanQuoted(['`', '{'], startLine, this.pos, true);
      if (chunk.bytes.length) parts.push({ kind: 'text', bytes: chunk.bytes });
      if (chunk.terminated === '`') break;
      if (this.src[this.pos] === '{') {
        this.error("'{{' is not allowed inside an interpolated string", startLine);
      }
      // The cursor now sits just past the '{' of an expression region.
      const exprStart = this.pos;
      const exprLine = this.line;
      this.skipInterpRegion();
      parts.push({ kind: 'expr', source: this.src.slice(exprStart, this.pos - 1), line: exprLine });
    }
    this.tokens.push({ type: 'interp', value: '<interp>', parts, line: startLine, s: this.tokStart, e: this.pos });
    return null;
  }

  /**
   * Advance past the balanced `{...}` body of an interpolation region.
   *
   * Nested braces, strings, long strings, comments and nested backtick
   * literals are skipped so the closing brace is the matching one. On return
   * the cursor sits just past that closing brace.
   */
  skipInterpRegion() {
    let depth = 1;
    while (depth > 0) {
      if (this.pos >= this.src.length) this.error('unfinished interpolation expression');
      const ch = this.src[this.pos];
      if (ch === '\n') {
        this.line++;
        this.pos++;
        continue;
      }
      if (ch === '-' && this.src[this.pos + 1] === '-') {
        while (this.pos < this.src.length && this.src[this.pos] !== '\n') this.pos++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        this.scanQuoted([ch], this.line);
        continue;
      }
      if (ch === '[') {
        const lb = this.readLongBracket();
        if (lb !== null) continue;
      }
      if (ch === '`') {
        this.pos++;
        this.skipInterpBody();
        continue;
      }
      if (ch === '{') depth++;
      if (ch === '}') depth--;
      this.pos++;
    }
  }

  /** Skip a nested backtick literal (the cursor starts after its backtick). */
  skipInterpBody() {
    for (;;) {
      const chunk = this.scanQuoted(['`', '{'], this.line, this.pos, true);
      if (chunk.terminated === '`') return;
      this.skipInterpRegion();
    }
  }

  /** Luau numeral literals: binary prefix and `_` digit separators. */
  readNumberLuau() {
    const start = this.pos;
    const startLine = this.line;
    const isHex = this.peek() === '0' && (this.peek(1) === 'x' || this.peek(1) === 'X');
    const isBin = this.peek() === '0' && (this.peek(1) === 'b' || this.peek(1) === 'B');
    const bad = (raw) => this.error(`malformed number near '${raw}'`, startLine);
    const skipSeparators = (isDigit) => {
      for (;;) {
        const ch = this.peek();
        if (ch === '_') {
          // A separator must sit between two digits.
          if (!isDigit(this.src[this.pos - 1]) || !isDigit(this.src[this.pos + 1])) bad(this.src.slice(start, this.pos + 2));
          this.pos++;
          continue;
        }
        if (ch && isDigit(ch)) {
          this.pos++;
          continue;
        }
        return;
      }
    };
    if (isBin) {
      this.pos += 2;
      if (this.peek() === '_') this.pos++; // Luau allows a separator right after the prefix (0b_0101)
      const digitsStart = this.pos;
      skipSeparators((ch) => ch === '0' || ch === '1');
      if (this.pos === digitsStart) bad(this.src.slice(start, this.pos + 1));
      if (this.isAlnum(this.peek() || '') || this.peek() === '.') bad(this.src.slice(start, this.pos + 1));
      const raw = this.src.slice(start, this.pos);
      return { raw, value: parseInt(raw.slice(2).replace(/_/g, ''), 2) };
    }
    if (isHex) {
      this.pos += 2;
      if (this.peek() === '_') this.pos++; // Luau allows a separator right after the prefix (0x_FF)
      skipSeparators((ch) => /[0-9a-fA-F]/.test(ch));
      if (this.peek() === '.') {
        this.pos++;
        skipSeparators((ch) => /[0-9a-fA-F]/.test(ch));
      }
      if (this.peek() === 'p' || this.peek() === 'P') {
        this.pos++;
        if (this.peek() === '+' || this.peek() === '-') this.pos++;
        skipSeparators((ch) => this.isDigit(ch));
      }
    } else {
      skipSeparators((ch) => this.isDigit(ch));
      if (this.peek() === '.') {
        this.pos++;
        skipSeparators((ch) => this.isDigit(ch));
      }
      if (this.peek() === 'e' || this.peek() === 'E') {
        this.pos++;
        if (this.peek() === '+' || this.peek() === '-') this.pos++;
        skipSeparators((ch) => this.isDigit(ch));
      }
    }
    const raw = this.src.slice(start, this.pos);
    if (this.isAlnum(this.peek() || '')) bad(this.src.slice(start, this.pos + 1));
    const plain = raw.replace(/_/g, '');
    const value = isHex ? parseHexNumber(plain) : Number(plain);
    if (value === null || Number.isNaN(value)) bad(raw);
    return { raw, value };
  }

  readNumber() {
    if (this.luau) return this.readNumberLuau();
    const start = this.pos;
    const startLine = this.line;
    if (this.peek() === '0' && (this.peek(1) === 'x' || this.peek(1) === 'X')) {
      this.pos += 2;
      while (/[0-9a-fA-F]/.test(this.peek() || '')) this.pos++;
      if (this.peek() === '.') {
        this.pos++;
        while (/[0-9a-fA-F]/.test(this.peek() || '')) this.pos++;
      }
      if (this.peek() === 'p' || this.peek() === 'P') {
        if (!/^[0-9a-fA-F]*(\.[0-9a-fA-F]*)?/.test(this.src.slice(start + 2, this.pos + 1))) {
          this.error('malformed number', startLine);
        }
        this.pos++;
        if (this.peek() === '+' || this.peek() === '-') this.pos++;
        while (this.isDigit(this.peek() || '')) this.pos++;
      }
      const raw = this.src.slice(start, this.pos);
      const value = parseHexNumber(raw);
      if (value === null) this.error(`malformed number near '${raw}'`, startLine);
      return { raw, value };
    }
    while (this.isDigit(this.peek() || '')) this.pos++;
    if (this.peek() === '.') {
      this.pos++;
      while (this.isDigit(this.peek() || '')) this.pos++;
    }
    if (this.peek() === 'e' || this.peek() === 'E') {
      this.pos++;
      if (this.peek() === '+' || this.peek() === '-') this.pos++;
      while (this.isDigit(this.peek() || '')) this.pos++;
    }
    const raw = this.src.slice(start, this.pos);
    const value = Number(raw);
    if (Number.isNaN(value)) this.error(`malformed number near '${raw}'`, startLine);
    return { raw, value };
  }

  tokenize() {
    const src = this.src;
    let i = 0;
    // Skip a shebang / leading '#' line, like the Lua standalone interpreter.
    if (src[0] === '#') {
      while (i < src.length && src[i] !== '\n') i++;
    }
    this.pos = i;

    while (this.pos < src.length) {
      const ch = src[this.pos];
      if (ch === '\n') {
        this.line++;
        this.pos++;
        continue;
      }
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\v' || ch === '\f') {
        this.pos++;
        continue;
      }
      this.tokStart = this.pos;
      const line = this.line;

      // Comments.
      if (ch === '-' && src[this.pos + 1] === '-') {
        this.pos += 2;
        if (this.peek() === '[') {
          const saved = this.pos;
          const lb = this.readLongBracket();
          if (lb === null) {
            this.pos = saved;
            while (this.pos < src.length && src[this.pos] !== '\n') this.pos++;
          }
          continue;
        }
        while (this.pos < src.length && src[this.pos] !== '\n') this.pos++;
        continue;
      }

      // Names / keywords.
      if (this.isAlpha(ch)) {
        const start = this.pos;
        while (this.isAlnum(this.peek() || '')) this.pos++;
        const name = src.slice(start, this.pos);
        if (name === 'goto') {
          this.error("'goto' is Lua 5.2 syntax; the Studfuscator VM targets Lua 5.1", line);
        }
        this.pushToken(KEYWORDS.has(name)
          ? { type: 'keyword', value: name, line }
          : { type: 'name', value: name, line });
        continue;
      }

      // Numbers.
      if (this.isDigit(ch) || (ch === '.' && this.isDigit(src[this.pos + 1]))) {
        const num = this.readNumber();
        this.pushToken({ type: 'number', value: num.value, raw: num.raw, line });
        continue;
      }

      // Strings.
      if (ch === '"' || ch === "'") {
        const bytes = this.readString(ch);
        this.pushToken({ type: 'string', value: bytes, line });
        continue;
      }

      // Long strings.
      if (ch === '[' && (src[this.pos + 1] === '[' || src[this.pos + 1] === '=')) {
        const lb = this.readLongBracket();
        if (lb !== null) {
          this.pushToken({ type: 'string', value: Buffer.from(lb, 'utf8'), line });
          continue;
        }
      }

      // Luau interpolation literals.
      if (this.luau && ch === '`') {
        this.pos++;
        this.readInterp();
        continue;
      }

      // Operators / punctuation.
      const three = src.substr(this.pos, 3);
      if (three === '...') {
        this.pushToken({ type: 'symbol', value: '...', line });
        this.pos += 3;
        continue;
      }
      if (this.luau && (three === '..=' || three === '//=')) {
        this.pushToken({ type: 'symbol', value: three, line });
        this.pos += 3;
        continue;
      }
      const two = src.substr(this.pos, 2);
      if (two === '..' || two === '==' || two === '~=' || two === '<=' || two === '>=') {
        this.pushToken({ type: 'symbol', value: two, line });
        this.pos += 2;
        continue;
      }
      if (this.luau && (two === '+=' || two === '-=' || two === '*=' || two === '/=' ||
          two === '%=' || two === '^=' || two === '//' || two === '::' || two === '->')) {
        this.pushToken({ type: 'symbol', value: two, line });
        this.pos += 2;
        continue;
      }
      if (this.luau && (ch === '&' || ch === '|' || ch === '?' || ch === '@')) {
        this.pushToken({ type: 'symbol', value: ch, line });
        this.pos++;
        continue;
      }
      if (two === '//') {
        this.error("'//' (floor division) is Lua 5.3 syntax; the Studfuscator VM targets Lua 5.1", line);
      }
      if (!this.luau && (two === '<<' || two === '>>')) {
        this.error("bitwise operators are Lua 5.3 syntax; the Studfuscator VM targets Lua 5.1", line);
      }
      if (two === '::') {
        this.error("labels ('::') are Lua 5.2 syntax; the Studfuscator VM targets Lua 5.1", line);
      }
      if ('+-*/%^#<>=(){}[];:,."\''.includes(ch)) {
        if (ch === '&' || ch === '|') {
          this.error(`bitwise operator '${ch}' is Lua 5.3 syntax`, line);
        }
        this.pushToken({ type: 'symbol', value: ch, line });
        this.pos++;
        continue;
      }
      if (ch === '&' || ch === '|') {
        this.error(`bitwise operator '${ch}' is Lua 5.3 syntax; the Studfuscator VM targets Lua 5.1`, line);
      }
      if (ch === '~') {
        this.error("'~' (bitwise xor) is Lua 5.3 syntax; the Studfuscator VM targets Lua 5.1", line);
      }
      if (ch === '!') {
        this.error("'!' is not a valid Lua operator (use 'not')", line);
      }
      this.error(`unexpected symbol near '${ch}'`, line);
    }
    this.pushToken({ type: 'eof', value: '<eof>', line: this.line });
    return this.tokens;
  }
}

function parseHexNumber(raw) {
  let s = raw.slice(2);
  let exp = 0;
  const pIdx = s.search(/[pP]/);
  if (pIdx >= 0) {
    exp = parseInt(s.slice(pIdx + 1), 10) || 0;
    s = s.slice(0, pIdx);
  }
  const dot = s.indexOf('.');
  let mantissa = 0;
  if (dot >= 0) {
    const intPart = s.slice(0, dot) || '0';
    const fracPart = s.slice(dot + 1) || '0';
    mantissa = parseInt(intPart, 16) || 0;
    for (let i = 0; i < fracPart.length; i++) {
      mantissa += parseInt(fracPart[i], 16) / Math.pow(16, i + 1);
    }
  } else {
    mantissa = parseInt(s, 16);
  }
  if (Number.isNaN(mantissa)) return null;
  return mantissa * Math.pow(2, exp);
}

/* -------------------------------------------------------------------------- */
/* Parser                                                                      */
/* -------------------------------------------------------------------------- */

class Parser {
  constructor(source, file, options) {
    this.file = file || '<input>';
    this.dialect = (options && options.dialect) || 'lua';
    this.tokens = new Lexer(source, this.file, { dialect: this.dialect }).tokenize();
    this.pos = 0;
  }

  get tok() {
    return this.tokens[this.pos];
  }

  get line() {
    return this.tok.line;
  }

  errorAt(msg, tok) {
    const t = tok || this.tok;
    throw new StudError(msg, { file: this.file, line: t.line });
  }

  expectSymbol(sym) {
    const t = this.tok;
    if (t.type !== 'symbol' || t.value !== sym) {
      this.errorAt(`'${sym}' expected near '${t.value}'`, t);
    }
    this.pos++;
  }

  expectKeyword(kw) {
    const t = this.tok;
    if (t.type !== 'keyword' || t.value !== kw) {
      this.errorAt(`'${kw}' expected near '${t.value}'`, t);
    }
    this.pos++;
  }

  testSymbol(sym) {
    const t = this.tok;
    if (t.type === 'symbol' && t.value === sym) {
      this.pos++;
      return true;
    }
    return false;
  }

  testKeyword(kw) {
    const t = this.tok;
    if (t.type === 'keyword' && t.value === kw) {
      this.pos++;
      return true;
    }
    return false;
  }

  checkName() {
    const t = this.tok;
    if (t.type !== 'name') this.errorAt(`<name> expected near '${t.value}'`, t);
    this.pos++;
    return t.value;
  }

  /* ----------------------------- statements ----------------------------- */

  parseChunk() {
    const body = this.parseBlock();
    if (this.tok.type !== 'eof') {
      this.errorAt(`'<eof>' expected near '${this.tok.value}'`);
    }
    return { type: 'Chunk', body, line: 1 };
  }

  blockEnd() {
    const t = this.tok;
    if (t.type === 'eof') return true;
    return t.type === 'keyword' && (t.value === 'end' || t.value === 'else' || t.value === 'elseif' || t.value === 'until');
  }

  parseBlock() {
    const line = this.line;
    const stats = [];
    for (;;) {
      if (this.blockEnd()) break;
      if (this.tok.type === 'keyword' && this.tok.value === 'return') {
        stats.push(this.parseReturn());
        break;
      }
      const st = this.parseStatement();
      if (st) {
        stats.push(st);
        // Lua 5.1 allows exactly one optional ';' after a statement
        // (`chunk ::= {stat [';']}`); a stray ';' is a syntax error there.
        this.testSymbol(';');
      }
    }
    return { type: 'Block', stats, line };
  }

  parseReturn() {
    const line = this.line;
    this.expectKeyword('return');
    let exprs = [];
    if (!this.blockEnd() && !this.testSymbol(';')) {
      exprs = this.parseExprList();
    }
    this.testSymbol(';');
    return { type: 'ReturnStatement', exprs, line };
  }

  parseStatement() {
    const t = this.tok;
    const line = t.line;
    if (t.type === 'keyword') {
      switch (t.value) {
        case 'break':
          this.pos++;
          return { type: 'BreakStatement', line };
        case 'do': {
          this.pos++;
          const body = this.parseBlock();
          this.expectKeyword('end');
          return { type: 'DoStatement', body, line };
        }
        case 'while': {
          this.pos++;
          const cond = this.parseExpr();
          this.expectKeyword('do');
          const body = this.parseBlock();
          this.expectKeyword('end');
          return { type: 'WhileStatement', cond, body, line };
        }
        case 'repeat': {
          this.pos++;
          const body = this.parseBlock();
          this.expectKeyword('until');
          const cond = this.parseExpr();
          return { type: 'RepeatStatement', body, cond, line };
        }
        case 'if':
          return this.parseIf();
        case 'for':
          return this.parseFor();
        case 'function':
          return this.parseFunctionStatement();
        case 'local':
          return this.parseLocal();
        default:
          break;
      }
    }
    return this.parseExprStatement();
  }

  parseIf() {
    const line = this.line;
    this.expectKeyword('if');
    const clauses = [];
    const cond = this.parseExpr();
    this.expectKeyword('then');
    const body = this.parseBlock();
    clauses.push({ cond, body });
    while (this.tok.type === 'keyword' && this.tok.value === 'elseif') {
      this.pos++;
      const c = this.parseExpr();
      this.expectKeyword('then');
      const b = this.parseBlock();
      clauses.push({ cond: c, body: b });
    }
    let elseBody = null;
    if (this.testKeyword('else')) {
      elseBody = this.parseBlock();
    }
    this.expectKeyword('end');
    return { type: 'IfStatement', clauses, elseBody, line };
  }

  parseFor() {
    const line = this.line;
    this.expectKeyword('for');
    const firstName = this.checkName();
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
    while (this.testSymbol(',')) names.push(this.checkName());
    this.expectKeyword('in');
    const exprs = this.parseExprList();
    this.expectKeyword('do');
    const body = this.parseBlock();
    this.expectKeyword('end');
    return { type: 'GenericForStatement', names, exprs, body, line };
  }

  parseFunctionStatement() {
    const line = this.line;
    this.expectKeyword('function');
    let target = { type: 'Name', name: this.checkName(), line };
    let isMethod = false;
    for (;;) {
      if (this.testSymbol('.')) {
        const name = this.checkName();
        target = { type: 'Index', obj: target, key: { type: 'String', value: Buffer.from(name, 'utf8'), line }, keyName: name, line };
      } else if (this.testSymbol(':')) {
        const name = this.checkName();
        target = { type: 'Index', obj: target, key: { type: 'String', value: Buffer.from(name, 'utf8'), line }, keyName: name, line };
        isMethod = true;
        break;
      } else {
        break;
      }
    }
    const func = this.parseFunctionBody(line, isMethod);
    return { type: 'AssignmentStatement', targets: [target], exprs: [func], line };
  }

  parseLocal() {
    const line = this.line;
    this.expectKeyword('local');
    if (this.testKeyword('function')) {
      const name = this.checkName();
      const func = this.parseFunctionBody(line, false);
      return { type: 'LocalFunctionStatement', name, func, line };
    }
    const names = [this.checkName()];
    while (this.testSymbol(',')) names.push(this.checkName());
    let exprs = [];
    if (this.testSymbol('=')) exprs = this.parseExprList();
    return { type: 'LocalStatement', names, exprs, line };
  }

  parseExprStatement() {
    const line = this.line;
    const first = this.parseSuffixedExpr();
    if (this.tok.type === 'symbol' && (this.tok.value === '=' || this.tok.value === ',')) {
      const targets = [first];
      while (this.testSymbol(',')) targets.push(this.parseSuffixedExpr());
      this.expectSymbol('=');
      const exprs = this.parseExprList();
      for (const t of targets) {
        if (t.type !== 'Name' && t.type !== 'Index') {
          this.errorAt('cannot assign to this expression', { line: t.line });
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

  parseExprList() {
    const exprs = [this.parseExpr()];
    while (this.testSymbol(',')) exprs.push(this.parseExpr());
    return exprs;
  }

  parseExpr(minPrec) {
    const prec = minPrec === undefined ? 0 : minPrec;
    let left;
    const t = this.tok;
    if ((t.type === 'keyword' && t.value === 'not') ||
        (t.type === 'symbol' && (t.value === '-' || t.value === '#'))) {
      this.pos++;
      const arg = this.parseExpr(UNARY_PREC);
      left = { type: 'UnOp', op: t.value, arg, line: t.line };
    } else {
      left = this.parseSimpleExpr();
    }
    for (;;) {
      const opTok = this.tok;
      let op = null;
      if (opTok.type === 'symbol' && BINOPS[opTok.value]) op = opTok.value;
      if (opTok.type === 'keyword' && BINOPS[opTok.value]) op = opTok.value;
      if (!op) break;
      const info = BINOPS[op];
      if (info.prec <= prec) break;
      this.pos++;
      const right = this.parseExpr(info.right ? info.prec - 1 : info.prec);
      left = { type: 'BinOp', op, left, right, line: opTok.line };
    }
    return left;
  }

  parseSimpleExpr() {
    const t = this.tok;
    switch (t.type) {
      case 'number':
        this.pos++;
        return { type: 'Number', value: t.value, raw: t.raw, line: t.line };
      case 'string':
        this.pos++;
        return { type: 'String', value: t.value, line: t.line };
      case 'keyword':
        if (t.value === 'nil') { this.pos++; return { type: 'Nil', line: t.line }; }
        if (t.value === 'true') { this.pos++; return { type: 'True', line: t.line }; }
        if (t.value === 'false') { this.pos++; return { type: 'False', line: t.line }; }
        if (t.value === 'function') {
          this.pos++;
          return this.parseFunctionBody(t.line, false);
        }
        break;
      case 'symbol':
        if (t.value === '...') {
          this.pos++;
          return { type: 'Vararg', line: t.line };
        }
        if (t.value === '{') return this.parseTable();
        break;
      default:
        break;
    }
    return this.parseSuffixedExpr();
  }

  parsePrimaryExpr() {
    const t = this.tok;
    if (t.type === 'name') {
      this.pos++;
      return { type: 'Name', name: t.value, line: t.line };
    }
    if (t.type === 'symbol' && t.value === '(') {
      this.pos++;
      const expr = this.parseExpr();
      this.expectSymbol(')');
      return { type: 'Paren', expr, line: t.line };
    }
    this.errorAt(`unexpected symbol near '${t.value}'`, t);
    return null;
  }

  parseSuffixedExpr() {
    let expr = this.parsePrimaryExpr();
    for (;;) {
      const t = this.tok;
      if (t.type === 'symbol') {
        if (t.value === '.') {
          this.pos++;
          const name = this.checkName();
          expr = {
            type: 'Index',
            obj: expr,
            key: { type: 'String', value: Buffer.from(name, 'utf8'), line: t.line },
            keyName: name,
            line: t.line,
          };
          continue;
        }
        if (t.value === '[') {
          this.pos++;
          const key = this.parseExpr();
          this.expectSymbol(']');
          expr = { type: 'Index', obj: expr, key, line: t.line };
          continue;
        }
        if (t.value === ':') {
          this.pos++;
          const name = this.checkName();
          const args = this.parseArgs();
          expr = {
            type: 'Call',
            func: expr,
            args,
            method: Buffer.from(name, 'utf8'),
            methodName: name,
            line: t.line,
          };
          continue;
        }
        if (t.value === '(' || t.value === '{') {
          const args = this.parseArgs();
          expr = { type: 'Call', func: expr, args, line: t.line };
          continue;
        }
      }
      if (t.type === 'string') {
        const bytes = t.value;
        this.pos++;
        expr = { type: 'Call', func: expr, args: [{ type: 'String', value: bytes, line: t.line }], line: t.line };
        continue;
      }
      break;
    }
    return expr;
  }

  parseArgs() {
    const t = this.tok;
    if (t.type === 'string') {
      this.pos++;
      return [{ type: 'String', value: t.value, line: t.line }];
    }
    if (t.type === 'symbol' && t.value === '{') {
      return [this.parseTable()];
    }
    this.expectSymbol('(');
    let args = [];
    if (!this.testSymbol(')')) {
      args = this.parseExprList();
      this.expectSymbol(')');
    }
    return args;
  }

  parseFunctionBody(line, isMethod) {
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
          break;
        }
        if (t.type !== 'name') this.errorAt(`<name> expected near '${t.value}'`, t);
        params.push(t.value);
        this.pos++;
        if (!this.testSymbol(',')) break;
      }
      this.expectSymbol(')');
    }
    const body = this.parseBlock();
    this.expectKeyword('end');
    return { type: 'Function', params, isVararg, body, line };
  }

  parseTable() {
    const t = this.tok;
    const line = t.line;
    this.expectSymbol('{');
    const fields = [];
    while (!(this.tok.type === 'symbol' && this.tok.value === '}')) {
      if (this.tok.type === 'symbol' && this.tok.value === '[') {
        this.pos++;
        const key = this.parseExpr();
        this.expectSymbol(']');
        this.expectSymbol('=');
        const value = this.parseExpr();
        fields.push({ kind: 'key', key, value, line: this.line });
      } else if (this.tok.type === 'name' && this.tokens[this.pos + 1]
        && this.tokens[this.pos + 1].type === 'symbol' && this.tokens[this.pos + 1].value === '=') {
        const nameTok = this.tok;
        this.pos += 2;
        const value = this.parseExpr();
        fields.push({
          kind: 'key',
          key: { type: 'String', value: Buffer.from(nameTok.value, 'utf8'), line: nameTok.line },
          value,
          line: nameTok.line,
        });
      } else {
        const value = this.parseExpr();
        fields.push({ kind: 'pos', value, line: value.line });
      }
      if (!this.testSymbol(',') && !this.testSymbol(';')) break;
    }
    this.expectSymbol('}');
    return { type: 'Table', fields, line };
  }
}

/**
 * Parse Lua source.
 *
 * @param {string} source Lua 5.1 text
 * @param {string|object} [options] file name, or `{ filename, dialect }`
 * @returns {object} chunk AST
 */
function parse(source, options) {
  const file = typeof options === 'string'
    ? options
    : (options && options.filename) || '<input>';
  const dialect = typeof options === 'object' && options ? options.dialect : 'lua';
  return new Parser(source, file, { dialect }).parseChunk();
}

module.exports = { parse, Parser, Lexer, KEYWORDS };
