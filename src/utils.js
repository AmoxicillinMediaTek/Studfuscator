'use strict';

/**
 * Studfuscator - shared utilities.
 *
 * Contains the deterministic-per-build random number generator, name
 * generation, diagnostics, Lua literal escaping and modular arithmetic
 * helpers used by every other module.
 */

const crypto = require('crypto');

/* -------------------------------------------------------------------------- */
/* Errors                                                                      */
/* -------------------------------------------------------------------------- */

class StudError extends Error {
  constructor(message, loc) {
    super(loc ? `${loc.file || '<input>'}:${loc.line}: ${message}` : message);
    this.name = 'StudError';
    this.loc = loc || null;
  }
}

/** Compiler diagnostic helper used across parser/compiler/macros. */
function diag(message, node, file) {
  const line = node && node.line ? node.line : 0;
  const err = new StudError(message, { line, file });
  err.isDiagnostic = true;
  return err;
}

/* -------------------------------------------------------------------------- */
/* Random number generator (sfc32)                                             */
/* -------------------------------------------------------------------------- */

class Rng {
  constructor(seed) {
    let a, b, c, d;
    if (seed === undefined) {
      const buf = crypto.randomBytes(16);
      a = buf.readUInt32LE(0);
      b = buf.readUInt32LE(4);
      c = buf.readUInt32LE(8);
      d = buf.readUInt32LE(12);
    } else if (Array.isArray(seed)) {
      a = seed[0] >>> 0;
      b = seed[1] >>> 0;
      c = seed[2] >>> 0;
      d = seed[3] >>> 0;
    } else {
      // FNV-1a expansion of a string/number seed.
      let h = 2166136261 >>> 0;
      const str = String(seed);
      const words = [];
      for (let round = 0; round < 4; round++) {
        for (let i = 0; i < str.length; i++) {
          h ^= str.charCodeAt(i);
          h = Math.imul(h, 16777619) >>> 0;
        }
        h = (h + round * 0x9e3779b9) >>> 0;
        words.push(h);
      }
      a = words[0];
      b = words[1];
      c = words[2];
      d = words[3];
    }
    this.a = a >>> 0;
    this.b = b >>> 0;
    this.c = c >>> 0;
    this.d = d >>> 0;
    // Warm up.
    for (let i = 0; i < 16; i++) this.next();
  }

  next() {
    let { a, b, c, d } = this;
    const t = (((a + b) >>> 0) + d) >>> 0;
    a = (b ^ (b >>> 9)) >>> 0;
    b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0;
    d = (d + 1) >>> 0;
    this.a = a;
    this.b = b;
    this.c = c;
    this.d = d;
    this.c = (this.c + t) >>> 0;
    return t;
  }

  /** Uniform integer in [min, max] (inclusive). */
  int(min, max) {
    if (max === undefined) {
      max = min;
      min = 0;
    }
    if (max < min) throw new Error('rng.int: bad range');
    const span = max - min + 1;
    return min + (this.next() % span);
  }

  /** Random float in [0, 1). */
  float() {
    return (this.next() >>> 0) / 4294967296;
  }

  chance(p) {
    return this.float() < p;
  }

  pick(arr) {
    return arr[this.next() % arr.length];
  }

  shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.next() % (i + 1);
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  /** In-place shuffle. */
  shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.next() % (i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  bytes(n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(this.next() & 0xff);
    return out;
  }
}

/* -------------------------------------------------------------------------- */
/* Name generation                                                            */
/* -------------------------------------------------------------------------- */

const LUA_KEYWORDS = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function',
  'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return', 'then',
  'true', 'until', 'while',
]);

class NameGen {
  constructor(rng, count) {
    this.rng = rng;
    this.used = new Set(LUA_KEYWORDS);
    this.cache = new Map();
    this.count = count || 0;
  }

  /** Stable, unique identifier for a logical slot (e.g. "vm.run"). */
  get(key) {
    if (this.cache.has(key)) return this.cache.get(key);
    const name = this.fresh();
    this.cache.set(key, name);
    return name;
  }

  fresh() {
    for (;;) {
      const len = this.rng.int(6, 11);
      let s = this.rng.pick(['_', '', '_', '']);
      const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
      const body = alphabet + '0123456789';
      for (let i = 0; i < len; i++) {
        s += this.rng.pick(body.split(''));
      }
      if (/^[0-9]/.test(s)) s = '_' + s;
      if (this.used.has(s)) continue;
      this.used.add(s);
      this.count++;
      return s;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Modular arithmetic                                                          */
/* -------------------------------------------------------------------------- */

function gcd(a, b) {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

/** Modular inverse of a mod m (gcd(a,m) must be 1). */
function modInverse(a, m) {
  let [old_r, r] = [((a % m) + m) % m, m];
  let [old_s, s] = [1, 0];
  while (r !== 0) {
    const q = Math.floor(old_r / r);
    [old_r, r] = [r, old_r - q * r];
    [old_s, s] = [s, old_s - q * s];
  }
  if (old_r !== 1) throw new Error('modInverse: not invertible');
  return ((old_s % m) + m) % m;
}

function coprimeBelow(rng, m) {
  for (;;) {
    const v = rng.int(3, m - 1);
    if (gcd(v, m) === 1) return v;
  }
}

/* -------------------------------------------------------------------------- */
/* Lua source emission helpers                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Escape an arbitrary byte string (array of byte values) into a Lua 5.1
 * string literal using decimal escapes. The result contains no plaintext.
 */
function bytesToLuaLiteral(bytes) {
  let out = '"';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] & 0xff;
    if (b < 100) out += '\\' + String(b).padStart(3, '0');
    else out += '\\' + String(b);
  }
  return out + '"';
}

function strToBytes(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) out.push(code);
    else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff) {
      // surrogate pair
      const next = str.charCodeAt(++i);
      const cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return out;
}

/** Render a JS number as a Lua numeric literal that round-trips exactly. */
function numberToLua(n) {
  if (!isFinite(n)) throw new StudError('cannot encode non-finite numeric constant');
  if (Number.isInteger(n) && Math.abs(n) <= 1e15) {
    return String(n);
  }
  const s = String(n);
  // JS uses exponent form like 1e+21 which Lua accepts as well.
  return s;
}

/** Split an array into chunks of `size`. */
function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Pretty duration. */
function fmtMs(ms) {
  return `${ms.toFixed(0)}ms`;
}

module.exports = {
  StudError,
  diag,
  Rng,
  NameGen,
  LUA_KEYWORDS,
  gcd,
  modInverse,
  coprimeBelow,
  bytesToLuaLiteral,
  strToBytes,
  numberToLua,
  chunkArray,
  fmtMs,
};
