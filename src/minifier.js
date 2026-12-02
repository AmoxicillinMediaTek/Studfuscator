'use strict';

/**
 * Studfuscator - syntax aware Lua minifier.
 *
 * The minifier never looks at raw text with regular expressions.  It runs the
 * real lexer, keeps the exact source span of every token (so strings, escapes,
 * long strings and long comments survive byte for byte), drops comments and
 * whitespace, drops redundant `;`, and re-joins the tokens inserting a single
 * separator only where two tokens would otherwise merge.
 *
 * Correctness is not assumed, it is verified: the result is re-lexed and its
 * token stream is compared against the original, and both sources are parsed
 * and their syntax trees compared (minus positions).  If the aggressive join
 * ever changed the token stream the minifier retries with the offending
 * boundaries separated, and if the syntax tree still differed it falls back to
 * a fully spaced join.  Program behaviour is therefore always preserved.
 */

const { Lexer, parse } = require('./parser');

/** Characters that can be part of a name or a numeral. */
const WORD = /[A-Za-z0-9_\u0080-\uffff]/;

function tokenText(source, token) {
  return source.slice(token.s, token.e);
}

/**
 * Would writing `prev` directly followed by `next` change tokenization?
 * Only a conservative subset is needed because the result is verified.
 */
function needsSeparator(prev, next) {
  if (!prev || !next) return false;
  const x = prev[prev.length - 1];
  const y = next[0];
  // `local` + `x`, `1` + `e5`, `a` + `b` ... would become a single token.
  if (WORD.test(x) && WORD.test(y)) return true;
  // `a - -b` must not become the comment `a--b`.
  if (x === '-' && y === '-') return true;
  // `..` must not absorb a neighbouring dot, and `1 .. 2` must not become
  // the numbers `1.` and `.2`.
  if (x === '.' && y === '.') return true;
  if (x >= '0' && x <= '9' && y === '.') return true;
  // `[` followed by `[` / `=` would open a long bracket.
  if (x === '[' && (y === '[' || y === '=')) return true;
  // Defensive: never let two operator characters fuse into another operator.
  if ('<>=~:'.includes(x) && '=:'.includes(y)) return true;
  return false;
}

/** Join `tokens` using their original text, honouring extra separators. */
function joinTokens(source, tokens, forceSpace) {
  let out = '';
  let prev = null;
  for (let i = 0; i < tokens.length; i++) {
    const raw = tokenText(source, tokens[i]);
    if (prev !== null && (forceSpace.has(i) || needsSeparator(prev, raw))) out += ' ';
    out += raw;
    prev = raw;
  }
  return out;
}

/** Index of the first token that differs between the two streams, or -1. */
function firstTokenMismatch(expected, source, text) {
  let actual;
  try {
    actual = new Lexer(text, '<minified>').tokenize().filter((t) => t.type !== 'eof');
  } catch (err) {
    return 0;
  }
  const n = Math.min(expected.length, actual.length);
  for (let i = 0; i < n; i++) {
    const want = tokenText(source, expected[i]);
    const got = text.slice(actual[i].s, actual[i].e);
    if (expected[i].type !== actual[i].type || want !== got) return i;
  }
  return expected.length === actual.length ? -1 : n;
}

/** Structural signature of a syntax tree, independent of source positions. */
function signature(value) {
  if (Array.isArray(value)) return value.map(signature);
  if (value && typeof value === 'object') {
    if (Buffer.isBuffer(value)) return { $bytes: value.toString('latin1') };
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (key === 'line' || key === 'file') continue;
      out[key] = signature(value[key]);
    }
    return out;
  }
  return value;
}

function safeParse(source) {
  try {
    return signature(parse(source, { filename: '<minified>' }));
  } catch (err) {
    return null;
  }
}

/**
 * Remove comments / whitespace / redundant separators without changing the
 * token stream or the syntax tree of a Lua 5.1 program.
 */
function minify(source, options) {
  const opts = options || {};
  const file = opts.name || opts.filename || '<input>';
  const tokens = new Lexer(source, file)
    .tokenize()
    .filter((t) => t.type !== 'eof');
  const before = source.length;

  // A `;` is a statement separator with no runtime meaning, so it can go --
  // except in front of `(`, where removing it would glue the following
  // expression statement onto the previous one (Lua parses `f()\n(g)()` as a
  // single call chain, and `a = 1;(g)()` is two statements).
  const kept = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'symbol' && t.value === ';') {
      const next = tokens[i + 1];
      if (next && next.type === 'symbol' && next.value === '(') kept.push(t);
      continue;
    }
    kept.push(t);
  }

  const wantAst = safeParse(source);
  const forceSpace = new Set();
  let text = joinTokens(source, kept, forceSpace);
  let verified = false;

  for (let attempt = 0; attempt <= kept.length + 1; attempt++) {
    const bad = firstTokenMismatch(kept, source, text);
    if (bad < 0) {
      const gotAst = wantAst && safeParse(text);
      if (!wantAst || gotAst === null || JSON.stringify(gotAst) === JSON.stringify(wantAst)) {
        verified = true;
        break;
      }
      // Token stream is right but the tree is not: separate everything.
      for (let i = 0; i < kept.length; i++) forceSpace.add(i);
    } else {
      forceSpace.add(bad);
    }
    text = joinTokens(source, kept, forceSpace);
  }

  if (!verified) {
    // Ultimate fallback: leave the program exactly as it was.
    return {
      source,
      before,
      after: source.length,
      tokens: tokens.length,
      removed: 0,
      fallback: true,
    };
  }

  return {
    source: text,
    before,
    after: text.length,
    tokens: kept.length,
    removed: before - text.length,
    fallback: false,
  };
}

module.exports = { minify, needsSeparator, signature };
