'use strict';

/**
 * Studfuscator - source language detection.
 *
 * The language is decided from the source text, never from the file name, so
 * `input.lua` that happens to contain Luau still works and `input.luau` that
 * only uses plain Lua is reported as Universal.
 *
 * Detection runs cheapest first:
 *
 *   1. A token scan with the Luau lexer finds syntax that Lua 5.1 cannot lex
 *      at all (`::`, `->`, `?`, `@`, `//`, `+=`, backtick interpolation,
 *      `type X =`). Any hit is conclusive proof of Luau.
 *   2. A strict Lua 5.1 parse.
 *   3. A Luau parse. Success under both grammars, with no Luau-only semantic
 *      (generalized iteration) and no target-only runtime name, is Universal
 *      (Lua/Luau).
 *   4. Runtime analysis: Roblox/Luau-only names select Luau, Lua-only names
 *      select Lua 5.1. If both are present the detector reports an ambiguous
 *      language instead of guessing, except for the few legacy Lua names that
 *      Roblox also provides (`loadstring`, `getfenv`, `setfenv`, `newproxy`):
 *      those never conflict with Roblox runtime names.
 *
 * If both parsers reject the file, the error from whichever got further into
 * the source is reported, so the message points at the real problem.
 */

const { Lexer, parse } = require('./parser');
const { parseLuau } = require('./luau-parser');

/**
 * Tokens that Lua 5.1 cannot produce at all, mapped to the Luau feature they
 * belong to. Anything here is proof of Luau syntax.
 */
const LUAU_TOKENS = new Map([
  ['::', 'type-cast'],
  ['->', 'function-type'],
  ['?', 'optional-type'],
  ['@', 'attribute'],
  ['//', 'floor-division'],
  ['//=', 'compound-assignment'],
  ['+=', 'compound-assignment'],
  ['-=', 'compound-assignment'],
  ['*=', 'compound-assignment'],
  ['/=', 'compound-assignment'],
  ['%=', 'compound-assignment'],
  ['^=', 'compound-assignment'],
  ['..=', 'compound-assignment'],
]);

/** Human readable labels used by the CLI, the Discord bot and the API. */
const LABELS = {
  universal: 'Universal (Lua/Luau)',
  lua: 'Lua 5.1',
  luau: 'Luau',
};

/** Which targets a detection result is genuinely compatible with. */
const COMPATIBLE = {
  universal: ['Lua 5.1', 'Luau'],
  lua: ['Lua 5.1'],
  luau: ['Luau'],
};

/**
 * Globals that belong to the Lua 5.1 standard library / runtime but are not
 * part of the selected Luau compatibility target.  Referencing one means the
 * source is syntactically 5.1 but is not genuinely portable to Luau.
 */
const LUA_ONLY_GLOBALS = new Set([
  'io',
  'package',
  'module',
  'setfenv',
  'getfenv',
  'loadstring',
  'loadfile',
  'dofile',
  'newproxy',
  'arg',
  'load',
]);

/**
 * Lua globals that Roblox Luau also provides. A script that calls one of these
 * next to `game`, `Instance` or another Roblox name is an ordinary Roblox
 * script, not a mix of two incompatible targets. `loadstring` is the common
 * case: Roblox exposes it (when LoadStringEnabled is on), so a server script
 * that also uses Roblox APIs must not be rejected as ambiguous.
 *
 * Keep this list narrow. `io`, `package`, `module`, `loadfile`, `dofile`,
 * `arg` and `load` are genuinely absent from Roblox/Luau, so pairing one of
 * them with a Roblox name really is ambiguous.
 */
const ROBLOX_SHARED_LUA_GLOBALS = new Set([
  'loadstring',
  'getfenv',
  'setfenv',
  'newproxy',
]);

/**
 * Globals provided by the Roblox/Luau runtime but not by standard Lua 5.1.
 * Seeing one means the program is syntactically translatable but still needs
 * the Roblox (or a Luau) runtime to actually run.
 */
const LUAU_RUNTIME_GLOBALS = new Set([
  'game',
  'workspace',
  'script',
  'plugin',
  'shared',
  'Instance',
  'Enum',
  'task',
  'typeof',
  'wait',
  'spawn',
  'delay',
  'tick',
  'elapsedTime',
  'time',
  'warn',
  'bit32',
  'utf8',
  'buffer',
  'vector',
  'Vector2',
  'Vector3',
  'Vector2int16',
  'Vector3int16',
  'CFrame',
  'Color3',
  'BrickColor',
  'UDim',
  'UDim2',
  'Ray',
  'Rect',
  'Region3',
  'Region3int16',
  'NumberRange',
  'NumberSequence',
  'NumberSequenceKeypoint',
  'ColorSequence',
  'ColorSequenceKeypoint',
  'TweenInfo',
  'Random',
  'DateTime',
  'PhysicalProperties',
  'Font',
  'Axes',
  'Faces',
  'PathWaypoint',
]);

/** `type Name` / `export type Name` in statement position. */
function looksLikeTypeAlias(tokens, index) {
  const name = tokens[index + 1];
  const after = tokens[index + 2];
  return !!(
    name &&
    name.type === 'name' &&
    after &&
    after.type === 'symbol' &&
    (after.value === '=' || after.value === '<')
  );
}

/** Cheap token pass: usable even when the source does not parse at all. */
function scanTokens(source, file) {
  const evidence = [];
  let tokens;
  try {
    tokens = new Lexer(source, file, { dialect: 'luau' }).tokenize();
  } catch (err) {
    return { evidence, error: err };
  }
  const seen = new Set();
  const add = (feature, line) => {
    if (seen.has(feature)) return;
    seen.add(feature);
    evidence.push({ feature, line, count: 1 });
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'interp') {
      add('string-interpolation', t.line);
      continue;
    }
    if (t.type === 'symbol' && LUAU_TOKENS.has(t.value)) {
      add(LUAU_TOKENS.get(t.value), t.line);
      continue;
    }
    if (t.type === 'name' && t.value === 'type' && looksLikeTypeAlias(tokens, i)) {
      add('type-alias', t.line);
      continue;
    }
    if (t.type === 'name' && t.value === 'export') {
      const next = tokens[i + 1];
      if (next && next.type === 'name' && next.value === 'type') {
        add('exported-type', t.line);
      }
    }
  }
  return { evidence, error: null };
}

/**
 * Find Luau generalized iteration (`for k, v in expr do`) anywhere in the AST.
 * The construct is valid 5.1 grammar but only means table iteration in Luau,
 * so it is the one ambiguous semantic that must be checked across nested
 * blocks and function bodies too.
 */
function findGeneralizedIteration(node, found) {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    for (const item of node) findGeneralizedIteration(item, found);
    return found;
  }
  if (node.type === 'GenericForStatement' && node.exprs && node.exprs.length === 1) {
    const expr = node.exprs[0];
    // A call or `...` may expand to the classic (iterator, state, control)
    // triple, so it stays valid 5.1. Any other single value is either a
    // table to iterate (Luau) or a non-callable iterator (a 5.1 bug), and
    // Luau is the useful reading.
    if (expr.type !== 'Call' && expr.type !== 'Vararg') {
      found.push({ feature: 'generalized-iteration', line: node.line });
    }
  }
  for (const key of Object.keys(node)) {
    if (key === 'parent') continue;
    const value = node[key];
    if (value && typeof value === 'object') findGeneralizedIteration(value, found);
  }
  return found;
}

/** Every name the program binds locally, used to silence false positives. */
function collectDeclaredNames(node, found) {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    for (const item of node) collectDeclaredNames(item, found);
    return found;
  }
  if (Array.isArray(node.params)) for (const p of node.params) if (typeof p === 'string') found.add(p);
  if (node.type === 'LocalStatement' || node.type === 'NumericForStatement' || node.type === 'GenericForStatement') {
    for (const n of node.names || []) if (typeof n === 'string') found.add(n);
    if (typeof node.name === 'string') found.add(node.name);
  }
  if (node.type === 'LocalFunctionStatement' && typeof node.name === 'string') found.add(node.name);
  for (const key of Object.keys(node)) {
    if (key === 'parent') continue;
    const value = node[key];
    if (value && typeof value === 'object') collectDeclaredNames(value, found);
  }
  return found;
}

/** Globals from the Luau runtime that the program still depends on. */
function collectRuntimeGlobals(node, found, seen, wanted) {
  const names = wanted || LUAU_RUNTIME_GLOBALS;
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    for (const item of node) collectRuntimeGlobals(item, found, seen, names);
    return found;
  }
  if (node.type === 'Name' && typeof node.name === 'string' && names.has(node.name)) {
    if (!seen.has(node.name)) {
      seen.add(node.name);
      found.push(node.name);
    }
  }
  for (const key of Object.keys(node)) {
    if (key === 'parent') continue;
    const value = node[key];
    if (value && typeof value === 'object') collectRuntimeGlobals(value, found, seen, names);
  }
  return found;
}

/** Runtime globals referenced by the program, minus names it binds itself. */
function runtimeGlobals(ast) {
  const declared = collectDeclaredNames(ast, new Set());
  return collectRuntimeGlobals(ast, [], new Set()).filter((name) => !declared.has(name));
}

/** Names from `wanted` referenced as globals (locals are excluded). */
function runtimeNames(ast, wanted) {
  const declared = collectDeclaredNames(ast, new Set());
  return collectRuntimeGlobals(ast, [], new Set(), wanted).filter((name) => !declared.has(name));
}

/** Build a detection result with the shared labels and compatibility list. */
function detectionResult(dialect, ast, options) {
  const opts = options || {};
  return {
    language: LABELS[dialect],
    dialect,
    compatible: COMPATIBLE[dialect].slice(),
    ast,
    features: opts.features || [],
    runtime: opts.runtime || runtimeGlobals(ast),
    luaOnly: opts.luaOnly || [],
    luauOnly: opts.luauOnly || [],
    attributeCount: opts.attributeCount || 0,
    typeCount: opts.typeCount || 0,
    syntax: !!opts.syntax,
  };
}

/** Refuse to guess when the runtime requirements point at both targets. */
function ambiguousError(file, luaOnly, luauOnly) {
  const err = new Error(
    `Ambiguous language in ${file}: Lua 5.1-only runtime ${luaOnly.join(', ')} `
    + `and Luau/Roblox-only runtime ${luauOnly.join(', ')} cannot both run on one target`,
  );
  err.code = 'ERR_AMBIGUOUS_LANGUAGE';
  err.ambiguous = true;
  err.luaOnly = luaOnly.slice();
  err.luauOnly = luauOnly.slice();
  return err;
}

function uniqueEvidence(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (seen.has(item.feature)) continue;
    seen.add(item.feature);
    out.push(item);
  }
  return out;
}

/**
 * Detect the source dialect from the AST and language features, never from the
 * file name.
 *
 * The three results are:
 *
 *   Universal (Lua/Luau)  parses under both grammars, uses no Luau-only
 *                         syntax/semantics and no target-only runtime.
 *   Luau                  uses Luau grammar or Luau/Roblox runtime features.
 *   Lua 5.1               valid 5.1 that is not portable to the Luau target,
 *                         either because the Luau grammar rejects it or
 *                         because it depends on a Lua-only runtime.
 *
 * If the runtime references need both targets at once the detector throws a
 * diagnostic instead of guessing.
 *
 * @param {string} source
 * @param {{filename?: string}} [options]
 * @returns {{language:string, dialect:string, compatible:string[], ast:object,
 *            features:Array, runtime:string[], luaOnly:string[],
 *            luauOnly:string[], attributeCount:number, typeCount:number,
 *            syntax:boolean}}
 */
function detect(source, options) {
  const file = (options && options.filename) || '<input>';
  const scan = scanTokens(source, file);

  // 1. Syntax Lua 5.1 cannot even lex is conclusive proof of Luau.
  if (scan.evidence.length) {
    const result = parseLuau(source, file);
    return detectionResult('luau', result.ast, {
      features: uniqueEvidence(result.features.concat(scan.evidence)),
      runtime: runtimeGlobals(result.ast),
      luauOnly: runtimeNames(result.ast, LUAU_RUNTIME_GLOBALS),
      attributeCount: result.attributeCount,
      typeCount: result.typeCount,
      syntax: true,
    });
  }

  // 2. Parse as strict Lua 5.1.
  let luaError = null;
  let luaAst = null;
  try {
    luaAst = parse(source, { filename: file, dialect: 'lua' });
  } catch (err) {
    luaError = err;
  }

  if (luaAst) {
    const ambiguous = findGeneralizedIteration(luaAst.body, []);
    if (!ambiguous.length) {
      // The universal decision requires a successful parse under the Luau
      // grammar too, not just a missing token hit.
      let luauResult = null;
      let luauError = null;
      try {
        luauResult = parseLuau(source, file);
      } catch (err) {
        luauError = err;
      }

      if (luauResult) {
        const luaOnly = runtimeNames(luaAst, LUA_ONLY_GLOBALS);
        const luauOnly = runtimeNames(luauResult.ast, LUAU_RUNTIME_GLOBALS);
        // Legacy Lua names that Roblox also offers do not contradict Roblox
        // runtime names; only the truly Lua-5.1-only ones do.
        const conflicting = luaOnly.filter((name) => !ROBLOX_SHARED_LUA_GLOBALS.has(name));
        if (conflicting.length && luauOnly.length) {
          throw ambiguousError(file, conflicting, luauOnly);
        }
        if (luauOnly.length) {
          // Plain grammar, but it depends on the Roblox/Luau runtime.
          return detectionResult('luau', luauResult.ast, {
            runtime: runtimeGlobals(luauResult.ast),
            luauOnly,
          });
        }
        if (luaOnly.length) {
          // Plain grammar, but it depends on Lua 5.1-only runtime features.
          return detectionResult('lua', luaAst, { luaOnly });
        }
        return detectionResult('universal', luaAst, { syntax: false });
      }

      // Lua 5.1 accepts it while Luau does not: genuine Lua-specific grammar.
      if (luauError) {
        return detectionResult('lua', luaAst, {
          features: [{ feature: 'lua-only-syntax', line: (luauError.loc && luauError.loc.line) || 0, count: 1 }],
        });
      }
    }
  }

  // 3. Luau grammar that the 5.1 parser rejects (types, if-expressions,
  //    continue, generalized iteration, ...).
  let luauError = null;
  let luauResult = null;
  try {
    luauResult = parseLuau(source, file);
  } catch (err) {
    luauError = err;
  }
  if (luauResult) {
    const features = luaAst ? findGeneralizedIteration(luaAst.body, []) : [];
    return detectionResult('luau', luauResult.ast, {
      features: uniqueEvidence(luauResult.features.concat(features)),
      runtime: runtimeGlobals(luauResult.ast),
      luauOnly: runtimeNames(luauResult.ast, LUAU_RUNTIME_GLOBALS),
      attributeCount: luauResult.attributeCount,
      typeCount: luauResult.typeCount,
      syntax: true,
    });
  }

  // 4. Neither grammar accepts the file: report the attempt that got furthest.
  const lineOf = (err) => (err && err.loc && err.loc.line) || 0;
  const best = lineOf(luauError) > lineOf(luaError) ? luauError : luaError;
  throw best || luaError || luauError;
}

/**
 * Public async detection API.  The work itself is synchronous; the async
 * signature keeps it usable from the Discord worker path without blocking a
 * caller's scheduling contract.
 *
 * @param {string} source
 * @param {{filename?: string}} [options]
 * @returns {Promise<ReturnType<typeof detect>>}
 */
async function detectLanguage(source, options) {
  return detect(source, options);
}

module.exports = {
  detect,
  detectLanguage,
  detectionResult,
  scanTokens,
  runtimeGlobals,
  runtimeNames,
  collectRuntimeGlobals,
  collectDeclaredNames,
  findGeneralizedIteration,
  LABELS,
  COMPATIBLE,
  LUA_ONLY_GLOBALS,
  ROBLOX_SHARED_LUA_GLOBALS,
  LUAU_RUNTIME_GLOBALS,
  LUAU_TOKENS,
};