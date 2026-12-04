'use strict';

/**
 * Studfuscator - virtual machine generator.
 *
 * Emits the self contained Lua 5.1 program that executes the protected
 * bytecode.  Everything in the emitted file is generated fresh for each
 * build: identifier names, opcode numbers, physical operand slots, shard
 * keys, block ids, masks and the constant cipher.
 *
 * The VM is a register machine: `HD` is the dispatch table, keyed by the
 * per build random opcode numbers, and every instruction is stored as five
 * masked words (opcode + four operands in physical slot order).
 */

const { OPS, OP_NAMES, BIAS, MOD } = require('./bytecode');
const { NameGen } = require('./utils');
const integrity = require('./integrity');
const antiTamper = require('./anti-tamper');
const luaCrypto = require('./lua-crypto-generator');
const { hmacSha256 } = require('./hmac');
const runtimeChecks = require('./runtime-checks');

const STRIDE = 5;

/* ------------------------------ Lua helpers ------------------------------- */

function luaBytes(bytes) {
  let out = '"';
  for (const b of bytes) out += '\\' + String(b).padStart(3, '0');
  return out + '"';
}

function num(n) {
  if (!Number.isFinite(n)) throw new Error('internal error: non finite literal');
  return String(n);
}

function list(values) {
  return '{' + values.join(',') + '}';
}

/**
 * Recover the flat, decoded instruction stream of one serialized prototype.
 *
 * The emitted program keeps its instructions sharded and masked.  This helper
 * is used only at build time, to learn the control-flow structure so the
 * generator can emit one straight-line Lua block per basic block.  The
 * runtime still reconstructs the operands from the sharded words during
 * initialisation (`DEC`), so the encoded representation remains the single
 * source of truth.
 */
function decodeSerializedProto(sp, plan) {
  const nameOf = new Map(OP_NAMES.map((name) => [plan.opnums[name], name]));
  const decode = (mask, enc) => {
    const v = (enc * mask.inv) % MOD;
    const d = (v - mask.add) % MOD;
    return d < 0 ? d + MOD : d;
  };
  const code = [];
  for (const key of sp.chunkKeys) {
    const chunk = sp.stored.find((c) => c.key === key);
    if (!chunk) throw new Error('internal error: missing instruction shard');
    for (let w = 0; w < chunk.words.length; w += STRIDE) {
      const word = chunk.words;
      const op = nameOf.get(decode(plan.masks[0], word[w]));
      if (!op) throw new Error('internal error: unknown encoded opcode');
      const operands = [0, 0, 0, 0];
      for (let k = 0; k < 4; k++) {
        const phys = plan.phys[k];
        operands[k] = decode(plan.masks[phys], word[w + phys]);
      }
      code.push({ op, a: operands[0], b: operands[1], c: operands[2], d: operands[3] });
    }
  }
  if (code.length !== sp.n) {
    throw new Error(`internal error: decoded ${code.length} instructions, expected ${sp.n}`);
  }
  return code;
}

/* -------------------------------- generator ------------------------------- */

function generate(bundle, rng, hooks) {
  const log = (hooks && hooks.log) || (() => {});
  const nm = new NameGen(rng);
  /** Cached fresh identifier for `key`. */
  const g = (key) => nm.get(key);

  const { consts, shards, plan } = bundle;

  /* ----------------------- prototype record layout ---------------------- */
  const fieldKeys = ['SH', 'CK', 'CS', 'N', 'BT', 'UV', 'NP', 'VA'];
  const slots = rng.shuffle(fieldKeys.map((_, i) => i + 1));
  const F = {};
  fieldKeys.forEach((k, i) => { F[k] = slots[i]; });
  /** Access prototype record field `key` of the Lua expression `subj`. */
  const PF = (key, subj) => `${subj}[${F[key]}]`;

  /* ------------------------------- data -------------------------------- */
  const protoRecords = shards.protos.map((sp) => {
    const rec = new Array(8);
    rec[F.SH - 1] = '{' + sp.stored.map((c) => `[${num(c.key)}]=${list(c.words.map(num))}`).join(',') + '}';
    rec[F.CK - 1] = list(sp.chunkKeys.map(num));
    rec[F.CS - 1] = num(sp.chunkSize);
    rec[F.N - 1] = num(sp.n);
    // block starts are stored 1 based: the interpreter program counter is 1 based.
    rec[F.BT - 1] = '{' + (sp.bt || []).map((e) => `[${num(e[0])}]=${num(e[1] + 1)}`).join(',') + '}';
    rec[F.UV - 1] = '{' + sp.upvals.map((u) => `{${u.kind},${num(u.idx)}}`).join(',') + '}';
    rec[F.NP - 1] = num(sp.nparams);
    rec[F.VA - 1] = sp.isVararg ? 'true' : 'false';
    return '{' + rec.join(',') + '}';
  });

  /* --------------------- integrity and runtime checks ------------------- */
  const sealData = {
    protos: shards.protos.map((sp) => ({
      chunks: sp.chunkKeys.map((k) => sp.stored.find((c) => c.key === k)),
    })),
    blob: Array.from(consts.blob),
    meta: consts.meta,
  };

  // Authenticate the final serialized program structures after encryption,
  // randomization, sharding and control-flow flattening have completed.
  const authVM = {
    protos: shards.protos.map((sp) => ({
      chunks: sp.chunkKeys.map((key) => sp.stored.find((c) => c.key === key)),
      chunkSize: sp.chunkSize, n: sp.n,
      bt: (sp.bt || []).map(([key, target]) => [key, target + 1]),
      upvals: sp.upvals, nparams: sp.nparams, isVararg: sp.isVararg,
    })),
    blob: sealData.blob, meta: sealData.meta,
    masks: plan.masks, phys: plan.phys,
    opcodes: OP_NAMES.map((name) => plan.opnums[name]),
    fields: fieldKeys.map((name) => F[name]),
    mainSlot: shards.mainSlot,
    buildId: rng.bytes(16),
    dispatchKeys: OP_NAMES.map((name) => plan.opnums[name]),
  };
  const buildId = authVM.buildId;
  const authKey = Buffer.from(rng.bytes(32));
  const authMac = hmacSha256(authKey, antiTamper.encodeVM(authVM));

  const spec = {
    F,
    P: g('P'),
    BL: g('BL'),
    KM: g('KM'),
    MK: g('MK'),
    HD: g('HD'),
    HDREF: g('HDREF'),
    OPMAP: g('OPMAP'),
    MAKERS: g('MAKERS'),
    SEAL: g('SEAL'),
    PROBE: g('PROBE'),
    FAIL: g('FAIL'),
    GUARD: g('GUARD'),
    AUDIT: g('AUDIT'),
    TRIPS: g('TRIPS'),
    CALLS: g('CALLS'),
    TRIPIDX: g('TRIPIDX'),
    DEPTHCHECK: g('DEPTH'),
    TYPE: g('type'),
    PAIRS: g('pairs'),
    TONUMBER: g('tonumber'),
    BYTE: g('byte'),
    CONCAT: g('tconcat'),
    FLOOR: g('floor'),
    ERR: '""',
    EXPECTED: '0',
    NOPS: '0',
    NP: '0',
  };

  log('Applying integrity checks');
  const seal = integrity.build(spec, sealData, rng);
  spec.EXPECTED = num(seal.expected);
  spec.NOPS = num(OP_NAMES.length);
  spec.NP = num(shards.protos.length);
  const errText = '"' + rng.bytes(16).toString('hex') + '"';
  spec.ERR = errText;

  const checks = runtimeChecks.build(spec, { protos: sealData.protos, masks: plan.masks }, rng);

  /* --------------------------- shared names ---------------------------- */
  const S = g('h.S');
  const R = 'R'; // register file local inside every block
  const I = g('h.i');
  const V = g('h.v');
  const RES = g('h.res');
  const KC = g('KC'); // lazy decoded constant cache (metatable backed)
  const KDEC = g('KDEC');
  const BF = g('BF'); // block id -> block function, per prototype
  const MAKERS = g('MAKERS');
  const RUNNERS = g('RUNNERS');
  const SETMT = g('setmetatable');
  const RAWSET = g('rawset');
  const RUNN = g('RUNN');
  const PK = g('pack');
  const MKC = g('MKC');
  const VMF = g('VMF');
  const PROTOS = g('P');
  const MM = g('MOD'); // 2^24 held in a local
  const FIELD = {
    r: g('af.r'), p: g('af.p'), u: g('af.u'), v: g('af.v'),
    e: g('af.e'), d: g('af.d'), va: g('af.va'),
  };
  const AR = `${S}.${FIELD.r}`;
  const AP = `${S}.${FIELD.p}`;
  const AU = `${S}.${FIELD.u}`;
  const AV = `${S}.${FIELD.v}`;
  const AE = `${S}.${FIELD.e}`;
  const AD = `${S}.${FIELD.d}`;
  const AVA = `${S}.${FIELD.va}`;

  const iw = plan.masks[0].inv;
  const ia = plan.masks[0].add;

  /* --------------------------- handler bodies --------------------------- */
  const ref = (o, k) => `R[${o[k]}]`;
  const val = (o, k) => `${o[k]}`;

  const bodies = {
    MOVE: (o) => [`${ref(o, 0)} = ${ref(o, 1)}`],

    LOADK: (o) => [`${ref(o, 0)} = ${KC}[${val(o, 1)}]`],

    LOADNIL: (o) => [`for ${I} = ${val(o, 0)}, ${val(o, 1)} do R[${I}] = nil end`],

    LOADBOOL: (o) => [`${ref(o, 0)} = ${val(o, 1)} ~= 0`],

    LOADINT: (o) => [`${ref(o, 0)} = ${val(o, 1)} - ${g('bias')}`],

    GETVR: (o) => [`${ref(o, 0)} = ${AVA}[${val(o, 1)} + 1]`],

    TOVR: (o) => [
      `local ${g('tovr.t')} = { n = ${val(o, 1)} }`,
      `for ${I} = 0, ${val(o, 1)} - 1 do ${g('tovr.t')}[${I} + 1] = R[${val(o, 0)} + ${I}] end`,
      `${AV} = ${g('tovr.t')}`,
    ],

    NEWBOX: (o) => [`${ref(o, 0)} = {}`],

    BOXARG: (o) => [
      `local ${g('ba.t')} = { R[${val(o, 0)}] }`,
      `${ref(o, 0)} = ${g('ba.t')}`,
    ],

    GETLOCAL: (o) => [`${ref(o, 0)} = ${ref(o, 1)}[1]`],

    SETLOCAL: (o) => [`${ref(o, 1)}[1] = ${ref(o, 0)}`],

    GETGLOBAL: (o) => [`${ref(o, 0)} = ${AE}[${KC}[${val(o, 1)}]]`],

    SETGLOBAL: (o) => [`${AE}[${KC}[${val(o, 1)}]] = ${ref(o, 0)}`],

    GETUP: (o) => [`${ref(o, 0)} = ${AU}[${val(o, 1)} + 1][1]`],

    SETUP: (o) => [`${AU}[${val(o, 1)} + 1][1] = ${ref(o, 0)}`],

    GETIDX: (o) => [`${ref(o, 0)} = ${ref(o, 1)}[${ref(o, 2)}]`],

    GETIDXK: (o) => [`${ref(o, 0)} = ${ref(o, 1)}[${KC}[${val(o, 2)}]]`],

    SETIDX: (o) => [`${ref(o, 1)}[${ref(o, 2)}] = ${ref(o, 0)}`],

    SETIDXK: (o) => [`${ref(o, 1)}[${KC}[${val(o, 2)}]] = ${ref(o, 0)}`],

    NEWTABLE: (o) => [`${ref(o, 0)} = {}`],

    SETLIST: (o) => [
      `local ${g('sl.t')} = ${ref(o, 0)}`,
      `local ${g('sl.b')} = ${val(o, 1)}`,
      `for ${I} = 1, ${val(o, 2)} do ${g('sl.t')}[${g('sl.b')} + ${I} - 1] = R[${val(o, 0)} + ${I}] end`,
    ],

    SETLISTV: (o) => [
      `local ${g('slv.t')} = ${ref(o, 0)}`,
      `local ${g('slv.b')} = ${val(o, 1)}`,
      `local ${V} = ${AV}`,
      `for ${I} = 1, ${V}.n do ${g('slv.t')}[${g('slv.b')} + ${I} - 1] = ${V}[${I}] end`,
    ],

    UNM: (o) => [`${ref(o, 0)} = -${ref(o, 1)}`],

    NOT: (o) => [`${ref(o, 0)} = not ${ref(o, 1)}`],

    LEN: (o) => [`${ref(o, 0)} = #${ref(o, 1)}`],

    EQ: (o) => [`${ref(o, 0)} = ${ref(o, 1)} == ${ref(o, 2)}`],

    NE: (o) => [`${ref(o, 0)} = ${ref(o, 1)} ~= ${ref(o, 2)}`],

    CONCAT: (o) => [
      `local ${g('cc.a')} = R[${val(o, 2)}]`,
      `for ${I} = ${val(o, 2)} - 1, ${val(o, 1)}, -1 do ${g('cc.a')} = R[${I}] .. ${g('cc.a')} end`,
      `${ref(o, 0)} = ${g('cc.a')}`,
    ],

    RETURN: (o) => [
      `local ${g('rt')} = { n = ${val(o, 1)} }`,
      `for ${I} = 0, ${val(o, 1)} - 1 do ${g('rt')}[${I} + 1] = R[${val(o, 0)} + ${I}] end`,
      `return ${g('rt')}`,
    ],

    RETURNV: () => [`return ${AV}`],

    RETURNE: (o) => [
      `local ${g('rte')} = { n = ${val(o, 1)} }`,
      `for ${I} = 0, ${val(o, 1)} - 1 do ${g('rte')}[${I} + 1] = R[${val(o, 0)} + ${I}] end`,
      `local ${g('rte.v')} = ${AV}`,
      `for ${I} = 1, ${g('rte.v')}.n do ${g('rte')}[${val(o, 1)} + ${I}] = ${g('rte.v')}[${I}] end`,
      `${g('rte')}.n = ${val(o, 1)} + ${g('rte.v')}.n`,
      `return ${g('rte')}`,
    ],

    VARARGVR: () => [`${AV} = ${AVA}`],

    JMP: (o) => [`return ${BF}[${val(o, 3)}]`],

    JMPIF: (o) => [`if ${ref(o, 0)} then return ${BF}[${val(o, 3)}] end`],

    JMPIFNOT: (o) => [`if not ${ref(o, 0)} then return ${BF}[${val(o, 3)}] end`],

    FORPREP: (o) => [
      `local ${g('fp.i')} = ${g('tonumber')}(R[${val(o, 0)}])`,
      `local ${g('fp.l')} = ${g('tonumber')}(R[${val(o, 0)} + 1])`,
      `local ${g('fp.s')} = ${g('tonumber')}(R[${val(o, 0)} + 2])`,
      `if ${g('fp.i')} == nil then ${g('error')}("'for' initial value must be a number", 0) end`,
      `if ${g('fp.l')} == nil then ${g('error')}("'for' limit must be a number", 0) end`,
      `if ${g('fp.s')} == nil then ${g('error')}("'for' step must be a number", 0) end`,
      `if ${g('fp.s')} == 0 then ${g('error')}("'for' step is zero", 0) end`,
      `R[${val(o, 0)}] = ${g('fp.i')}`,
      `R[${val(o, 0)} + 1] = ${g('fp.l')}`,
      `R[${val(o, 0)} + 2] = ${g('fp.s')}`,
      `if (${g('fp.s')} > 0 and ${g('fp.i')} > ${g('fp.l')}) or (${g('fp.s')} < 0 and ${g('fp.i')} < ${g('fp.l')}) then`,
      `  return ${BF}[${val(o, 3)}]`,
      `end`,
      `R[${val(o, 0)} + 3] = ${g('floor')}((${g('fp.l')} - ${g('fp.i')}) / ${g('fp.s')})`,
    ],

    FORLOOP: (o) => [
      `local ${g('fl.c')} = R[${val(o, 0)} + 3]`,
      `if ${g('fl.c')} > 0 then`,
      `  R[${val(o, 0)} + 3] = ${g('fl.c')} - 1`,
      `  R[${val(o, 0)}] = R[${val(o, 0)}] + R[${val(o, 0)} + 2]`,
      `  return ${BF}[${val(o, 3)}]`,
      `end`,
    ],

    TFORCALL: (o) => [
      `local ${g('tc.f')} = R[${val(o, 0)}]`,
      `local ${g('tc.s')} = R[${val(o, 0)} + 1]`,
      `local ${g('tc.c')} = R[${val(o, 0)} + 2]`,
      `local ${g('tc.r')} = ${PK}(${g('tc.f')}(${g('tc.s')}, ${g('tc.c')}))`,
      `for ${I} = 1, ${val(o, 2)} do R[${val(o, 1)} + ${I} - 1] = ${g('tc.r')}[${I}] end`,
      `R[${val(o, 0)} + 2] = ${g('tc.r')}[1]`,
    ],

    TFORLOOP: (o) => [
      `if R[${val(o, 0)} + 2] == nil then return ${BF}[${val(o, 3)}] end`,
    ],

    CLOSURE: (o) => [
      `local ${g('cl.uv')} = ${PF('UV', `${PROTOS}[${val(o, 1)}]`)}`,
      `local ${g('cl.u')} = {}`,
      `for ${I} = 1, #${g('cl.uv')} do`,
      `  local ${g('cl.e')} = ${g('cl.uv')}[${I}]`,
      `  if ${g('cl.e')}[1] == 0 then ${g('cl.u')}[${I}] = R[${g('cl.e')}[2]] else ${g('cl.u')}[${I}] = ${AU}[${g('cl.e')}[2] + 1] end`,
      `end`,
      `${ref(o, 0)} = ${MKC}(${PROTOS}[${val(o, 1)}], ${g('cl.u')})`,
    ],
  };

  const binaryOps = {
    ADD: '+', SUB: '-', MUL: '*', DIV: '/', MOD: '%', POW: '^',
    LT: '<', LE: '<=', GT: '>', GE: '>=',
  };
  for (const [op, sym] of Object.entries(binaryOps)) {
    bodies[op] = (o) => [`${ref(o, 0)} = ${ref(o, 1)} ${sym} ${ref(o, 2)}`];
  }

  /* ----------------------------- calls ---------------------------------- */
  function callBody(o, extra) {
    const at = g('call.at');
    const fn = g('call.fn');
    const rec = g('call.rec');
    const lines = [
      `local ${fn} = ${ref(o, 0)}`,
      `local ${at} = { n = ${val(o, 1)} }`,
      `for ${I} = 0, ${val(o, 1)} - 1 do ${at}[${I} + 1] = R[${val(o, 2)} + ${I}] end`,
    ];
    if (extra) {
      lines.push(`local ${g('call.v')} = ${AV}`);
      lines.push(`for ${I} = 1, ${g('call.v')}.n do ${at}[${val(o, 1)} + ${I}] = ${g('call.v')}[${I}] end`);
      lines.push(`${at}.n = ${val(o, 1)} + ${g('call.v')}.n`);
    }
    lines.push(`local ${rec} = ${VMF}[${fn}]`);
    lines.push(`if ${rec} == nil then`);
    lines.push(`  ${RES} = ${PK}(${fn}(${g('unpack')}(${at}, 1, ${at}.n)))`);
    lines.push(`else`);
    lines.push(`  ${RES} = ${PK}(${RUNN}(${rec}[1], ${rec}[2], ${AD} + 1, ${g('getfenv')}(${fn}), ${g('unpack')}(${at}, 1, ${at}.n)))`);
    lines.push(`end`);
    lines.push(`${g('AUDIT')}()`);
    // Inside a compiled block there is no per-instruction dispatch to return
    // to: a variable-result call simply stores its result list and continues
    // with the next instruction of the same block.
    lines.push(`if ${val(o, 3)} == 255 then`);
    lines.push(`  ${AV} = ${RES}`);
    lines.push(`elseif ${val(o, 3)} ~= 0 then`);
    lines.push(`  for ${I} = 1, ${val(o, 3)} do R[${val(o, 0)} + ${I} - 1] = ${RES}[${I}] end`);
    lines.push(`end`);
    return lines;
  }

  bodies.CALL = (o) => callBody(o, false);
  bodies.CALLE = (o) => callBody(o, true);

  /* ------------------------------ assembly ------------------------------ */
  const L = [];
  const entryName = g('ENTRY');
  const entryFn = g('entryfn');
  const CS = 'co';

  L.push('-- studfuscator | .gg/KKDyJPCvXz');
  L.push(`local ${entryName} = (function()`);
  L.push(
    `  local ${g('tonumber')}, ${g('type')}, ${g('error')}, ${g('pairs')}, ${g('select')}, `
    + `${g('tostring')}, ${g('unpack')}, ${g('getfenv')}, ${SETMT}, ${RAWSET} = `
    + 'tonumber, type, error, pairs, select, tostring, unpack, getfenv, setmetatable, rawset',
  );
  L.push(`  local ${g('byte')}, ${g('char')}, ${g('tconcat')} = string.byte, string.char, table.concat`);
  L.push(`  local ${g('floor')} = math.floor`);
  L.push(`  local ${MM} = ${num(MOD)}`);
  L.push(`  local ${g('bias')} = ${num(BIAS)}`);
  L.push(`  local ${g('LIMIT')} = ${num(checks.limit)}`);
  L.push(`  local ${g('BL')} = ${luaBytes(consts.blob)}`);
  L.push(`  local ${g('KM')} = ${list(consts.meta.map(num))}`);
  L.push(`  local ${g('MK')} = {${plan.masks.map((m) => `{${num(m.mul)},${num(m.inv)},${num(m.add)}}`).join(',')}}`);
  const OM = g('OPMAP');
  const PHYS = g('PHYSMAP');
  const FM = g('FIELDMAP');
  const BID = g('BUILDID');
  L.push(`  local ${OM} = ${list(OP_NAMES.map((name) => num(plan.opnums[name])))}`);
  L.push(`  local ${PHYS} = ${list(plan.phys.map(num))}`);
  L.push(`  local ${FM} = ${list(fieldKeys.map((name) => num(F[name])))}`);
  L.push(`  local ${BID} = ${list(buildId.map(num))}`);

  // decoy constants: never used, they only blur the data section
  const d1 = g('decoy.1');
  const d2 = g('decoy.2');
  L.push(`  local ${d1}, ${d2} = ${rng.int(1000, 999999)}, ${rng.int(1000, 999999)}`);
  L.push(`  if ${d1} > ${d2} then ${d1} = ${d1} - ${d2} end`);

  L.push(`  local ${PROTOS} = {${protoRecords.join(',')}}`);
  L.push(`  local ${MAKERS}, ${RUNNERS} = {}, {}`);
  L.push('');
  L.push('  -- integrity seal');
  L.push(seal.lua.split('\n').map((s) => '  ' + s).join('\n'));
  L.push('');
  L.push(`  local ${g('CALLS')}, ${g('TRIPIDX')} = 0, 1`);
  L.push('  -- runtime guards');
  L.push(checks.lua.split('\n').map((s) => '  ' + s).join('\n'));
  L.push('');
  L.push(`  local ${g('VOID')} = { n = 0 }`);
  L.push(`  local function ${PK}(...) return { n = ${g('select')}('#', ...), ... } end`);
  L.push('');
  L.push('  -- pure Lua 5.1 SHA-256 and HMAC-SHA-256');
  L.push(luaCrypto.generateLuaCrypto('AT').split('\n').map((s) => '  ' + s).join('\n'));
  L.push('');
  L.push('  -- authenticate serialized VM tables before constructing the dispatcher');
  L.push(luaCrypto.generateVMVerifier({
    P: PROTOS, BL: g('BL'), KM: g('KM'), MK: g('MK'), OM, PH: PHYS, FM, BID,
    F, mainSlot: num(shards.mainSlot), FAIL: g('FAIL'),
  }, authKey.toString('hex'), authMac.toString('hex')).split('\n').map((s) => '  ' + s).join('\n'));

  L.push('');
  L.push(`  local function ${KDEC}(${g('kn')})`);
  const q = g('kq');
  const cMask = consts.metaMask;
  const MD = num(MOD);
  const cInv = num(cMask.inv);
  const cAdd = num(cMask.add);
  L.push(`    local ${q} = (${g('kn')} - 1) * ${num(consts.metaStride)}`);
  for (let i = 0; i < 4; i++) {
    L.push(
      `    local ${g('km' + i)} = (${g('KM')}[${q} + ${i + 1}] * ${cInv} % ${MD} - ${cAdd}) % ${MD}`,
    );
  }
  L.push(`    local ${g('kstep')} = 1 + ${g('km2')} % 11`);
  L.push(`    local ${g('kparts')} = {}`);
  L.push(`    local ${g('kacc')} = {}`);
  L.push(`    local ${g('kn2')} = 0`);
  L.push(`    for ${g('ki')} = 1, ${g('km1')} do`);
  L.push(`      ${g('kn2')} = ${g('kn2')} + 1`);
  L.push(
    `      ${g('kacc')}[${g('kn2')}] = ${g('char')}((${g('byte')}(${g('BL')}, ${g('km0')} + ${g('ki')})`
    + ` + ${g('ki')} * ${g('kstep')} + ${g('km2')}) % 256)`,
  );
  L.push(`      if ${g('kn2')} >= 128 or ${g('ki')} == ${g('km1')} then`);
  L.push(`        ${g('kparts')}[#${g('kparts')} + 1] = ${g('tconcat')}(${g('kacc')})`);
  L.push(`        ${g('kacc')} = {}`);
  L.push(`        ${g('kn2')} = 0`);
  L.push(`      end`);
  L.push(`    end`);
  L.push(`    local ${g('ks')} = ${g('tconcat')}(${g('kparts')})`);
  L.push(`    if ${g('km3')} == 1 then return ${g('tonumber')}(${g('ks')}) end`);
  L.push(`    return ${g('ks')}`);
  L.push(`  end`);
  // A plain table with an __index metamethod gives a fast path: the first use
  // of a constant decrypts it and stores it with rawset, every later use is a
  // normal table hit.  Nothing is decrypted on the instruction hot path.
  L.push(`  local ${KC} = ${SETMT}({}, { __index = function(${g('kt')}, ${g('kk')})`
    + ` local ${g('kv')} = ${KDEC}(${g('kk')}) ${RAWSET}(${g('kt')}, ${g('kk')}, ${g('kv')}) return ${g('kv')} end })`);
  L.push('');
  L.push(`  local ${RUNN}, ${MKC}, ${VMF}, ${RES}`);
  L.push('');

  /* -------------------- instruction reconstruction ---------------------- */
  // One flat operand array per prototype, rebuilt from the sharded words on
  // first execution.  Only the four operand values are needed at run time:
  // the opcode is compiled into the block body itself.
  const DEC = g('DEC');
  const dpr = g('dec.p');
  const shN = g('dec.sh');
  const ckD = g('dec.ck');
  const csD = g('dec.cs');
  const nD = g('dec.n');
  const outD = g('dec.out');
  const posD = g('dec.pos');
  const ciD = g('dec.ci');
  const arrD = g('dec.arr');
  const cntD = g('dec.cnt');
  const jD = g('dec.j');
  const bD = g('dec.b');
  L.push(`  local function ${DEC}(${dpr})`);
  L.push(`    local ${shN}, ${ckD} = ${dpr}[${F.SH}], ${dpr}[${F.CK}]`);
  L.push(`    local ${csD}, ${nD} = ${dpr}[${F.CS}], ${dpr}[${F.N}]`);
  L.push(`    local ${outD} = {}`);
  L.push(`    local ${posD} = 0`);
  L.push(`    for ${ciD} = 1, #${ckD} do`);
  L.push(`      local ${arrD} = ${shN}[${ckD}[${ciD}]]`);
  L.push(`      local ${cntD} = ${nD} - (${ciD} - 1) * ${csD}`);
  L.push(`      if ${cntD} > ${csD} then ${cntD} = ${csD} end`);
  L.push(`      for ${jD} = 0, ${cntD} - 1 do`);
  L.push(`        local ${bD} = ${jD} * ${STRIDE}`);
  for (let k = 0; k < 4; k++) {
    const phys = plan.phys[k];
    const mask = plan.masks[phys];
    L.push(
      `        ${outD}[${posD} + ${k + 1}] = (${num(mask.inv)} * ${arrD}[${bD} + ${phys + 1}] `
      + `% ${MM} - ${num(mask.add)}) % ${MM}`,
    );
  }
  L.push(`        ${posD} = ${posD} + 4`);
  L.push(`      end`);
  L.push(`    end`);
  L.push(`    return ${outD}`);
  L.push(`  end`);
  L.push('');

  /* ----------------------- compiled basic blocks ------------------------ */
  // Two code shapes are emitted, chosen per prototype:
  //
  //   * local-register form (the common case): the whole prototype becomes
  //     one Lua function with one local per virtual register and a small
  //     if/elseif dispatch over the (still indirect, still randomised) block
  //     ids.  Arithmetic, moves and comparisons therefore compile down to
  //     plain Lua locals instead of table lookups.
  //   * table-register fallback: used only for prototypes with more registers
  //     than a Lua function can hold.  It keeps the per-block closures.
  //
  // In both forms a jump reads its target block id from the reconstructed
  // operand stream; the original adjacency never appears in the output.
  const O = g('O');
  const protoN = g('mk.proto');
  const argsN = g('li.args');
  const REG = g('reg');
  for (let i = 0; i < 220; i++) nm.used.add(`${REG}_${i}`);
  const LOCAL_REG_LIMIT = 170;
  const upvalsBySlot = new Map();
  shards.protos.forEach((sp, i) => upvalsBySlot.set(i + 1, sp.upvals));

  const reg = (n) => `${REG}_${n}`;
  const kx = (slot) => `${KC}[${num(slot)}]`;
  const blockTarget = (base) => `${O}[${num(base + 4)}]`;
  const LP = g('lm.p'), LU = g('lm.u'), LD = g('lm.d'), LE = g('lm.e');
  const LV = g('lm.v'), LVA = g('lm.va');
  const prN = g('ac.p');
  const uN = g('ac.u');
  const vaN = g('ac.va');
  const dN = g('ac.d');
  const enN = g('ac.e');
  const npN = g('ac.np');
  const totN = g('ac.tot');
  const cntN = g('ac.cnt');
  const stN = g('ac.st');
  const vatN = g('ac.vat');

  function localInstruction(ins, base, nextBase, nextOp) {
    const { op, a, b, c, d } = ins;
    const A = reg(a), B = reg(b), C = reg(c);
    switch (op) {
      // A self-move is a no-op; the compiler emits them as padding and as
      // unboxing placeholders, so they are dropped from the hot blocks.
      case 'MOVE': return a === b ? [] : [`${A} = ${B}`];
      case 'LOADK': return [`${A} = ${kx(b)}`];
      case 'LOADNIL': {
        const lines = [];
        for (let i = a; i <= b; i++) lines.push(`${reg(i)} = nil`);
        return lines;
      }
      case 'LOADBOOL': return [`${A} = ${b !== 0 ? 'true' : 'false'}`];
      case 'LOADINT': return [`${A} = ${num(b - BIAS)}`];
      case 'GETVR': return [`${A} = ${LVA}[${num(b + 1)}]`];
      case 'TOVR': {
        const vals = [];
        for (let i = 0; i < b; i++) vals.push(reg(a + i));
        return [`${LV} = { n = ${num(b)}${vals.length ? ', ' + vals.join(', ') : ''} }`];
      }
      case 'NEWBOX': return [`${A} = {}`];
      case 'BOXARG': return [`${A} = { ${A} }`];
      case 'GETLOCAL': return [`${A} = ${B}[1]`];
      case 'SETLOCAL': return [`${B}[1] = ${A}`];
      case 'GETGLOBAL': return [`${A} = ${LE}[${kx(b)}]`];
      case 'SETGLOBAL': return [`${LE}[${kx(b)}] = ${A}`];
      case 'GETUP': return [`${A} = ${LU}[${num(b + 1)}][1]`];
      case 'SETUP': return [`${LU}[${num(b + 1)}][1] = ${A}`];
      case 'GETIDX': return [`${A} = ${B}[${C}]`];
      case 'GETIDXK': return [`${A} = ${B}[${kx(c)}]`];
      case 'SETIDX': return [`${B}[${C}] = ${A}`];
      case 'SETIDXK': return [`${B}[${kx(c)}] = ${A}`];
      case 'NEWTABLE': return [`${A} = {}`];
      case 'SETLIST': {
        const t = g('sl.t');
        const lines = [`local ${t} = ${A}`];
        for (let i = 1; i <= c; i++) lines.push(`${t}[${num(b + i - 1)}] = ${reg(a + i)}`);
        return lines;
      }
      case 'SETLISTV': {
        const t = g('slv.t');
        const v = g('slv.v');
        return [
          `local ${t} = ${A}`,
          `local ${v} = ${LV}`,
          `for ${I} = 1, ${v}.n do ${t}[${num(b)} + ${I} - 1] = ${v}[${I}] end`,
        ];
      }
      case 'UNM': return [`${A} = -${B}`];
      case 'NOT': return [`${A} = not ${B}`];
      case 'LEN': return [`${A} = #${B}`];
      case 'ADD': return [`${A} = ${B} + ${C}`];
      case 'SUB': return [`${A} = ${B} - ${C}`];
      case 'MUL': return [`${A} = ${B} * ${C}`];
      case 'DIV': return [`${A} = ${B} / ${C}`];
      case 'MOD': return [`${A} = ${B} % ${C}`];
      case 'POW': return [`${A} = ${B} ^ ${C}`];
      case 'EQ': return [`${A} = ${B} == ${C}`];
      case 'NE': return [`${A} = ${B} ~= ${C}`];
      case 'LT': return [`${A} = ${B} < ${C}`];
      case 'LE': return [`${A} = ${B} <= ${C}`];
      case 'GT': return [`${A} = ${B} > ${C}`];
      case 'GE': return [`${A} = ${B} >= ${C}`];
      case 'CONCAT': {
        if (b >= c) return [`${A} = ${C}`];
        const parts = [];
        for (let i = b; i <= c; i++) parts.push(reg(i));
        return [`${A} = ${parts.join(' .. ')}`];
      }
      case 'RETURN': {
        const vals = [];
        for (let i = 0; i < b; i++) vals.push(reg(a + i));
        // Results are returned as ordinary multiple values; the caller either
        // assigns them directly (fixed result count) or packs them (variable
        // result count).  No result table is allocated on the common path.
        return [vals.length ? `return ${vals.join(', ')}` : 'return'];
      }
      case 'RETURNV': {
        const v = g('rte.v');
        return [`local ${v} = ${LV}`, `return ${g('unpack')}(${v}, 1, ${v}.n)`];
      }
      case 'RETURNE': {
        const v = g('rte.v');
        const vals = [];
        for (let i = 0; i < b; i++) vals.push(reg(a + i));
        return [
          `local ${v} = ${LV}`,
          `return ${vals.concat([`${g('unpack')}(${v}, 1, ${v}.n)`]).join(', ')}`,
        ];
      }
      case 'VARARGVR': return [`${LV} = ${LVA}`];
      case 'JMP': return [`pc = ${blockTarget(base)}`];
      case 'JMPIF':
      case 'JMPIFNOT': {
        const cond = op === 'JMPIF' ? A : `not ${A}`;
        if (nextOp !== 'JMP') throw new Error(`internal error: ${op} without fallthrough edge`);
        return [`if ${cond} then pc = ${blockTarget(base)} else pc = ${blockTarget(nextBase)} end`];
      }
      case 'FORPREP': {
        if (nextOp !== 'JMP') throw new Error('internal error: FORPREP without fallthrough edge');
        const i = g('fp.i'), l = g('fp.l'), s = g('fp.s');
        return [
          `local ${i} = ${g('tonumber')}(${A})`,
          `local ${l} = ${g('tonumber')}(${reg(a + 1)})`,
          `local ${s} = ${g('tonumber')}(${reg(a + 2)})`,
          `if ${i} == nil then ${g('error')}("'for' initial value must be a number", 0) end`,
          `if ${l} == nil then ${g('error')}("'for' limit must be a number", 0) end`,
          `if ${s} == nil then ${g('error')}("'for' step must be a number", 0) end`,
          `if ${s} == 0 then ${g('error')}("'for' step is zero", 0) end`,
          `${A} = ${i}`,
          `${reg(a + 1)} = ${l}`,
          `${reg(a + 2)} = ${s}`,
          `if (${s} > 0 and ${i} > ${l}) or (${s} < 0 and ${i} < ${l}) then`,
          `  pc = ${blockTarget(base)}`,
          `else`,
          `  ${reg(a + 3)} = ${g('floor')}((${l} - ${i}) / ${s})`,
          `  pc = ${blockTarget(nextBase)}`,
          `end`,
        ];
      }
      case 'FORLOOP': {
        if (nextOp !== 'JMP') throw new Error('internal error: FORLOOP without fallthrough edge');
        const cN = g('fl.c');
        return [
          `local ${cN} = ${reg(a + 3)}`,
          `if ${cN} > 0 then`,
          `  ${reg(a + 3)} = ${cN} - 1`,
          `  ${A} = ${A} + ${reg(a + 2)}`,
          `  pc = ${blockTarget(base)}`,
          `else`,
          `  pc = ${blockTarget(nextBase)}`,
          `end`,
        ];
      }
      case 'TFORCALL': {
        const f = g('tc.f'), st = g('tc.s'), cN = g('tc.c'), r = g('tc.r');
        const lines = [
          `local ${f} = ${A}`,
          `local ${st} = ${reg(a + 1)}`,
          `local ${cN} = ${reg(a + 2)}`,
          `local ${r} = ${PK}(${f}(${st}, ${cN}))`,
        ];
        for (let i = 1; i <= c; i++) lines.push(`${reg(b + i - 1)} = ${r}[${i}]`);
        lines.push(`${reg(a + 2)} = ${r}[1]`);
        return lines;
      }
      case 'TFORLOOP': {
        if (nextOp !== 'JMP') throw new Error('internal error: TFORLOOP without fallthrough edge');
        return [`if ${reg(a + 2)} == nil then pc = ${blockTarget(base)} else pc = ${blockTarget(nextBase)} end`];
      }
      case 'CLOSURE': {
        const ups = upvalsBySlot.get(b) || [];
        const captures = ups.map((u) => (u.kind === 0 ? reg(u.idx) : `${LU}[${num(u.idx + 1)}]`));
        return [`${A} = ${MKC}(${PROTOS}[${num(b)}], {${captures.join(', ')}})`];
      }
      case 'CALL':
      case 'CALLE': {
        const fn = g('call.fn'), rec = g('call.rec'), res = g('call.res');
        const argv = [];
        for (let i = 0; i < b; i++) argv.push(reg(c + i));
        const lines = [`local ${fn} = ${A}`];
        if (op === 'CALLE') {
          const v = g('call.v');
          lines.push(`local ${v} = ${LV}`);
          argv.push(`${g('unpack')}(${v}, 1, ${v}.n)`);
        }
        const argList = argv.join(', ');
        const argTail = argList ? `, ${argList}` : '';
        lines.push(`local ${rec} = ${VMF}[${fn}]`);
        lines.push(`if ${rec} == nil then`);
        // Native call: arguments are passed directly, no packed table.
        if (d === 255) {
          lines.push(`  ${LV} = ${PK}(${fn}(${argList}))`);
        } else if (d === 0) {
          lines.push(`  ${fn}(${argList})`);
        } else if (d <= 8) {
          const lhs = [];
          for (let i = 0; i < d; i++) lhs.push(reg(a + i));
          lines.push(`  ${lhs.join(', ')} = ${fn}(${argList})`);
        } else {
          lines.push(`  local ${res} = ${PK}(${fn}(${argList}))`);
          for (let i = 1; i <= d; i++) lines.push(`  ${reg(a + i - 1)} = ${res}[${i}]`);
        }
        lines.push(`else`);
        // VM call: arguments and results are both passed directly.
        const callExpr = `${RUNN}(${rec}[1], ${rec}[2], ${LD} + 1, ${g('getfenv')}(${fn})${argTail})`;
        if (d === 255) {
          lines.push(`  ${LV} = ${PK}(${callExpr})`);
        } else if (d === 0) {
          lines.push(`  ${callExpr}`);
        } else if (d <= 8) {
          const lhs = [];
          for (let i = 0; i < d; i++) lhs.push(reg(a + i));
          lines.push(`  ${lhs.join(', ')} = ${callExpr}`);
        } else {
          lines.push(`  local ${res} = ${PK}(${callExpr})`);
          for (let i = 1; i <= d; i++) lines.push(`  ${reg(a + i - 1)} = ${res}[${i}]`);
        }
        lines.push(`end`);
        lines.push(`${g('CALLS')} = ${g('CALLS')} + 1`);
        lines.push(`if ${g('CALLS')} > ${g('TRIPS')}[${g('TRIPIDX')}] then ${g('AUDIT')}() end`);
        return lines;
      }
      default:
        return null;
    }
  }

  const blockCode = shards.protos.map((sp, pi) => {
    const code = decodeSerializedProto(sp, plan);
    const starts = (sp.bt || []).map(([id, start]) => ({ id, start }))
      .sort((a, b) => a.start - b.start);
    const blocks = starts.map((blk, i) => ({
      id: blk.id,
      start: blk.start,
      end: i + 1 < starts.length ? starts[i + 1].start : code.length,
    }));
    if (!blocks.length) throw new Error('internal error: prototype has no basic blocks');
    const entry = blocks.find((b) => b.start === 0);
    if (!entry) throw new Error('internal error: prototype has no entry block');

    // Static reachability.  The compiler can leave an unreachable trailing
    // RETURN after a body that already returns; dropping such blocks keeps the
    // dispatch chain and the emitted source smaller.  Targets are already the
    // final (randomised) block ids, so this is exact.
    const byId = new Map(blocks.map((b) => [b.id, b]));
    const reachable = new Set();
    const stack = [entry.id];
    while (stack.length) {
      const id = stack.pop();
      if (reachable.has(id)) continue;
      const blk = byId.get(id);
      if (!blk) throw new Error('internal error: jump to unknown block');
      reachable.add(id);
      const last = code[blk.end - 1];
      const prev = code[blk.end - 2];
      const branchOp = prev && (prev.op === 'JMPIF' || prev.op === 'JMPIFNOT'
        || prev.op === 'FORPREP' || prev.op === 'FORLOOP' || prev.op === 'TFORLOOP');
      if (last.op === 'JMP' && branchOp) {
        // A conditional block ends with the branch followed by the explicit
        // fallthrough JMP appended by control-flow flattening.
        stack.push(prev.d);
        stack.push(last.d);
      } else if (last.op === 'JMP') {
        stack.push(last.d);
      }
    }
    const live = blocks.filter((b) => reachable.has(b.id));
    return { sp, pi, code, blocks: live, allBlocks: blocks, entryId: entry.id };
  });

  const isReturnOp = (op) => op === 'RETURN' || op === 'RETURNV' || op === 'RETURNE';

  /** Emit the instructions of [start, end) at the given indentation. */
  function emitLocalRange(info, start, end, indent) {
    for (let idx = start; idx < end; idx++) {
      const ins = info.code[idx];
      const nextOp = idx + 1 < end ? info.code[idx + 1].op : null;
      const lines = localInstruction(ins, idx * 4, (idx + 1) * 4, nextOp);
      if (!lines) throw new Error(`internal error: no local code for ${ins.op}`);
      if (nextOp === 'JMP' && (ins.op === 'JMPIF' || ins.op === 'JMPIFNOT'
          || ins.op === 'FORPREP' || ins.op === 'FORLOOP' || ins.op === 'TFORLOOP')) {
        idx += 1;
      }
      if (lines.length === 0) continue;
      L.push(`${indent}do`);
      for (const lineText of lines) L.push(`${indent}  ${lineText}`);
      L.push(`${indent}end`);
    }
  }

  /**
   * Emit one basic block's instructions at the given indentation.
   *
   * A numeric `for` loop that occupies a single basic block (the common case:
   * its body has no branches) ends with FORLOOP followed by the appended
   * fallthrough JMP, and the loop edge points back at the block itself.  Such
   * a block is emitted as a real Lua `while` loop, so iteration no longer
   * costs a trip through the `pc` dispatch chain.
   */
  function emitLocalBlock(info, blk, indent) {
    const end = blk.end;
    const last = info.code[end - 1];
    const prev = info.code[end - 2];
    if (prev && prev.op === 'FORLOOP' && last && last.op === 'JMP' && prev.d === blk.id) {
      const a = prev.a;
      const cN = g('fl.c');
      L.push(`${indent}while true do`);
      emitLocalRange(info, blk.start, end - 2, `${indent}  `);
      L.push(`${indent}  local ${cN} = ${reg(a + 3)}`);
      L.push(`${indent}  if ${cN} > 0 then`);
      L.push(`${indent}    ${reg(a + 3)} = ${cN} - 1`);
      L.push(`${indent}    ${reg(a)} = ${reg(a)} + ${reg(a + 2)}`);
      L.push(`${indent}  else`);
      L.push(`${indent}    pc = ${num(last.d)}`);
      L.push(`${indent}    break`);
      L.push(`${indent}  end`);
      L.push(`${indent}end`);
      return;
    }
    emitLocalRange(info, blk.start, blk.end, indent);
  }

  function emitLocalMaker(info) {
    const slot = info.pi + 1;
    const pcN = 'pc';
    const runnerN = g('li.runner');
    const maxRegs = Math.max(1, info.sp.maxRegs);
    L.push(`  ${MAKERS}[${PROTOS}[${num(slot)}]] = function(${protoN})`);
    L.push(`    local ${O} = ${DEC}(${protoN})`);
    L.push(`    local function ${runnerN}(${prN}, ${uN}, ${dN}, ${enN}, ...)`);
    const decl = [];
    for (let i = 0; i < maxRegs; i++) decl.push(reg(i));
    // Only the declared parameters come from the argument list; the remaining
    // virtual registers start as nil.  This is the same convention as before
    // but the arguments are passed directly instead of in a packed table.
    const nparams = info.sp.nparams || 0;
    if (nparams > 0) L.push(`      local ${decl.slice(0, nparams).join(', ')} = ...`);
    if (decl.length > nparams) L.push(`      local ${decl.slice(nparams).join(', ')}`);
    // The activation components are kept in locals rather than a state table:
    // every call site (CALL, CLOSURE, the entry point) already has them, so
    // this removes one table allocation per call.
    L.push(`      local ${LP}, ${LU}, ${LD}, ${LE} = ${prN}, ${uN}, ${dN}, ${enN}`);
    L.push(`      local ${LV} = ${g('VOID')}`);
    if (info.sp.isVararg) {
      L.push(`      local ${LVA} = ${g('VOID')}`);
      L.push(`      local ${npN} = ${prN}[${F.NP}]`);
      L.push(`      local ${cntN} = ${g('select')}('#', ...) - ${npN}`);
      L.push(`      if ${cntN} < 0 then ${cntN} = 0 end`);
      L.push(`      ${LVA} = { n = ${cntN} }`);
      L.push(`      for ${I} = 1, ${cntN} do ${LVA}[${I}] = ${g('select')}(${npN} + ${I}, ...) end`);
    }
    const live = info.blocks;
    const lastBlock = live[live.length - 1];
    const lastOp = lastBlock ? info.code[lastBlock.end - 1].op : null;
    if (live.length === 1 && isReturnOp(lastOp)) {
      // A leaf body needs no program counter and no dispatch at all.
      emitLocalBlock(info, live[0], '      ');
    } else {
      L.push(`      local ${pcN} = ${num(info.entryId)}`);
      L.push(`      while true do`);
      live.forEach((blk, bi) => {
        L.push(`        ${bi === 0 ? 'if' : 'elseif'} ${pcN} == ${num(blk.id)} then`);
        emitLocalBlock(info, blk, '          ');
      });
      L.push('        else');
      L.push(`          ${g('FAIL')}()`);
      L.push('        end');
      L.push('      end');
    }
    L.push('    end');
    L.push(`    return { run = ${runnerN} }`);
    L.push('  end');
  }

  function emitTableMaker(info) {
    const slot = info.pi + 1;
    const fN = g('li.f');
    const outN = g('li.out');
    const entryN = g('li.entry');
    const stN = g('tm.s');
    const vatN = g('tm.va');
    L.push(`  ${MAKERS}[${PROTOS}[${num(slot)}]] = function(${protoN})`);
    L.push(`    local ${O} = ${DEC}(${protoN})`);
    L.push(`    local ${BF} = {}`);
    for (const blk of info.blocks) {
      L.push(`    ${BF}[${num(blk.id)}] = function(${S})`);
      L.push(`      local ${R} = ${AR}`);
      for (let idx = blk.start; idx < blk.end; idx++) {
        const ins = info.code[idx];
        const body = bodies[ins.op];
        if (!body) throw new Error(`internal error: missing VM handler for ${ins.op}`);
        const base = idx * 4;
        const o = [0, 1, 2, 3].map((k) => `${O}[${base + k + 1}]`);
        L.push('      do');
        for (const lineText of body(o)) L.push('        ' + lineText);
        L.push('      end');
      }
      L.push('    end');
    }
    L.push(`    local ${entryN} = ${BF}[${num(info.entryId)}]`);
    const argsN = g('tm.args');
    L.push(`    return { run = function(${prN}, ${uN}, ${dN}, ${enN}, ...)`);
    L.push(`      local ${argsN} = ${PK}(...)`);
    L.push(`      local ${R} = {}`);
    L.push(`      local ${npN} = ${prN}[${F.NP}]`);
    L.push(`      for ${I} = 1, ${npN} do ${R}[${I} - 1] = ${argsN}[${I}] end`);
    L.push(`      local ${vatN} = ${g('VOID')}`);
    L.push(`      if ${prN}[${F.VA}] then`);
    L.push(`        local ${totN} = ${argsN}.n or 0`);
    L.push(`        local ${cntN} = ${totN} - ${npN}`);
    L.push(`        if ${cntN} < 0 then ${cntN} = 0 end`);
    L.push(`        ${vatN} = { n = ${cntN} }`);
    L.push(`        for ${I} = 1, ${cntN} do ${vatN}[${I}] = ${argsN}[${npN} + ${I}] end`);
    L.push(`      end`);
    L.push(
      `      local ${stN} = { ${FIELD.r} = ${R}, ${FIELD.p} = ${prN}, ${FIELD.u} = ${uN}, `
      + `${FIELD.v} = ${g('VOID')}, ${FIELD.e} = ${enN}, ${FIELD.d} = ${dN}, ${FIELD.va} = ${vatN} }`,
    );
    L.push(`      local ${fN} = ${entryN}`);
    L.push(`      while true do`);
    L.push(`        local ${outN} = ${fN}(${stN})`);
    L.push(`        if ${g('type')}(${outN}) == 'table' then return ${g('unpack')}(${outN}, 1, ${outN}.n) end`);
    L.push(`        ${fN} = ${outN}`);
    L.push(`      end`);
    L.push('    end }');
    L.push('  end');
  }

  for (const info of blockCode) {
    if (info.sp.maxRegs <= LOCAL_REG_LIMIT) emitLocalMaker(info);
    else emitTableMaker(info);
  }
  L.push('');

  /* --------------------------- closures -------------------------------- */
  const mkP = g('mk.p');
  const mkU = g('mk.u');
  const mkv = g('mk.v');
  L.push(`  ${VMF} = {}`);
  L.push(`  ${MKC} = function(${mkP}, ${mkU})`);
  L.push(`    local ${mkv}`);
  L.push(`    ${mkv} = function(...)`);
  L.push(`      return ${RUNN}(${mkP}, ${mkU}, 1, ${g('getfenv')}(${mkv}), ...)`);
  L.push(`    end`);
  L.push(`    ${VMF}[${mkv}] = { ${mkP}, ${mkU} }`);
  L.push(`    return ${mkv}`);
  L.push(`  end`);
  L.push('');

  /* ------------------------- activation factory ------------------------- */
  // A call hands the activation components straight to the cached runner.  No
  // intermediate state table is allocated and there is no second dispatch
  // function on the call path.
  const runnerN = g('li.runner');
  const makerN = g('li.maker');
  L.push(`  ${RUNN} = function(${prN}, ${uN}, ${dN}, ${enN}, ...)`);
  L.push(`    if ${dN} > ${g('LIMIT')} then ${g('FAIL')}() end`);
  L.push(`    local ${runnerN} = ${RUNNERS}[${prN}]`);
  L.push(`    if ${runnerN} == nil then`);
  L.push(`      local ${makerN} = ${MAKERS}[${prN}]`);
  L.push(`      if ${makerN} == nil then ${g('FAIL')}() end`);
  L.push(`      ${runnerN} = ${makerN}(${prN})`);
  L.push(`      if ${g('type')}(${runnerN}.run) ~= 'function' then ${g('FAIL')}() end`);
  L.push(`      ${RUNNERS}[${prN}] = ${runnerN}`);
  L.push(`    end`);
  L.push(`    return ${runnerN}.run(${prN}, ${uN}, ${dN}, ${enN}, ...)`);
  L.push(`  end`);
  L.push('');

  L.push(`  local ${entryFn}`);
  L.push(`  ${entryFn} = function(...)`);
  L.push(`    return ${RUNN}(${PROTOS}[${num(shards.mainSlot)}], {}, 1, ${g('getfenv')}(1), ...)`);
  L.push(`  end`);
  L.push(`  ${g('GUARD')}()`);
  L.push(`  return ${entryFn}`);
  L.push(`end)()`);
  L.push(`return ${entryName}(...)`);

  return { lua: L.join('\n') + '\n', names: { entry: entryName } };
}

module.exports = { generate, STRIDE };
