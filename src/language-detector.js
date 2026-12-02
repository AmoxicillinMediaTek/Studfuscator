'use strict';

/**
 * Studfuscator - source language detection.
 *
 * The language is decided from the source text, never from the file name, so
 * `input.lua` that happens to contain Luau still works and `input.luau` that
 * only uses plain Lua is reported as Lua.
 *
 * Detection runs in three passes, cheapest first:
 *
 *   1. A token scan with the Luau lexer finds syntax that Lua 5.1 cannot lex
 *      at all (`::`, `->`, `?`, `@`, `//`, `+=`, backtick interpolation,
 *      `type X =`). Any hit is conclusive.
 *   2. A strict Lua 5.1 parse. Success means the file is valid 5.1; the AST is
 *      then inspected for the one construct that is valid in both dialects but
 *      means something else in Luau (generalized iteration).
 *   3. A Luau parse. Success means the file only differs by grammar that the
 *      5.1 parser rejects (type annotations, if-expressions, `continue`).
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
  'require',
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

/** Nested loops own their `continue`, so only the top level is inspected. */
function findGeneralizedIteration(block, found) {
  if (!block || !block.stats) return found;
  for (const st of block.stats) {
    if (!st) continue;
    if (st.type === 'GenericForStatement' && st.exprs && st.exprs.length === 1) {
      const expr = st.exprs[0];
      // A call or `...` may expand to the classic (iterator, state, control)
      // triple, so it stays valid 5.1. Any other single value is either a
      // table to iterate (Luau) or a non-callable iterator (a 5.1 bug), and
      // Luau is the useful reading.
      if (expr.type !== 'Call' && expr.type !== 'Vararg') found.push({ feature: 'generalized-iteration', line: st.line });
    }
    if (st.type === 'DoStatement') findGeneralizedIteration(st.body, found);
    if (st.type === 'IfStatement') {
      for (const clause of st.clauses || []) findGeneralizedIteration(clause.body, found);
      findGeneralizedIteration(st.elseBody, found);
    }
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
function collectRuntimeGlobals(node, found, seen) {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    for (const item of node) collectRuntimeGlobals(item, found, seen);
    return found;
  }
  if (node.type === 'Name' && typeof node.name === 'string' && LUAU_RUNTIME_GLOBALS.has(node.name)) {
    if (!seen.has(node.name)) {
      seen.add(node.name);
      found.push(node.name);
    }
  }
  for (const key of Object.keys(node)) {
    if (key === 'parent') continue;
    const value = node[key];
    if (value && typeof value === 'object') collectRuntimeGlobals(value, found, seen);
  }
  return found;
}

/** Runtime globals referenced by the program, minus names it binds itself. */
function runtimeGlobals(ast) {
  const declared = collectDeclaredNames(ast, new Set());
  return collectRuntimeGlobals(ast, [], new Set()).filter((name) => !declared.has(name));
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
 * @param {string} source
 * @param {{filename?: string}} [options]
 * @returns {{language:'lua'|'luau', ast:object, features:Array, runtime:string[],
 *            attributeCount:number, typeCount:number, syntax:boolean}}
 */
function detect(source, options) {
  const file = (options && options.filename) || '<input>';
  const scan = scanTokens(source, file);

  // 1. Syntax Lua 5.1 cannot even lex.
  if (scan.evidence.length) {
    const result = parseLuau(source, file);
    return {
      language: 'luau',
      ast: result.ast,
      features: uniqueEvidence(result.features.concat(scan.evidence)),
      runtime: runtimeGlobals(result.ast),
      attributeCount: result.attributeCount,
      typeCount: result.typeCount,
      syntax: true,
    };
  }

  // 2. Plain Lua 5.1, with the one ambiguous construct checked.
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
      return {
        language: 'lua',
        ast: luaAst,
        features: [],
        runtime: runtimeGlobals(luaAst),
        attributeCount: 0,
        typeCount: 0,
        syntax: false,
      };
    }
  }

  // 3. Luau grammar that the 5.1 parser rejects.
  let luauError = null;
  let luauResult = null;
  try {
    luauResult = parseLuau(source, file);
  } catch (err) {
    luauError = err;
  }
  if (luauResult) {
    const features = luaAst ? findGeneralizedIteration(luaAst.body, []) : [];
    return {
      language: 'luau',
      ast: luauResult.ast,
      features: uniqueEvidence(luauResult.features.concat(features)),
      runtime: runtimeGlobals(luauResult.ast),
      attributeCount: luauResult.attributeCount,
      typeCount: luauResult.typeCount,
      syntax: true,
    };
  }

  // 4. Neither grammar accepts the file: report the attempt that got furthest.
  const lineOf = (err) => (err && err.loc && err.loc.line) || 0;
  const best = lineOf(luauError) > lineOf(luaError) ? luauError : luaError;
  throw best || luaError || luauError;
}

module.exports = {
  detect,
  scanTokens,
  runtimeGlobals,
  collectRuntimeGlobals,
  collectDeclaredNames,
  findGeneralizedIteration,
  LUAU_RUNTIME_GLOBALS,
  LUAU_TOKENS,
};