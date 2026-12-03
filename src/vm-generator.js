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
  const R = 'R'; // register file local inside every handler
  const C = 'C'; // prototype record local inside every handler
  const I = g('h.i');
  const V = g('h.v');
  const RES = g('h.res');
  const KX = g('KX');
  const RUN = g('RUN');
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

    LOADK: (o) => [`${ref(o, 0)} = ${KX}(${val(o, 1)})`],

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

    GETGLOBAL: (o) => [`${ref(o, 0)} = ${AE}[${KX}(${val(o, 1)})]`],

    SETGLOBAL: (o) => [`${AE}[${KX}(${val(o, 1)})] = ${ref(o, 0)}`],

    GETUP: (o) => [`${ref(o, 0)} = ${AU}[${val(o, 1)} + 1][1]`],

    SETUP: (o) => [`${AU}[${val(o, 1)} + 1][1] = ${ref(o, 0)}`],

    GETIDX: (o) => [`${ref(o, 0)} = ${ref(o, 1)}[${ref(o, 2)}]`],

    GETIDXK: (o) => [`${ref(o, 0)} = ${ref(o, 1)}[${KX}(${val(o, 2)})]`],

    SETIDX: (o) => [`${ref(o, 1)}[${ref(o, 2)}] = ${ref(o, 0)}`],

    SETIDXK: (o) => [`${ref(o, 1)}[${KX}(${val(o, 2)})] = ${ref(o, 0)}`],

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

    JMP: (o) => [`return ${PF('BT', C)}[${val(o, 3)}]`],

    JMPIF: (o) => [`if ${ref(o, 0)} then return ${PF('BT', C)}[${val(o, 3)}] end`],

    JMPIFNOT: (o) => [`if not ${ref(o, 0)} then return ${PF('BT', C)}[${val(o, 3)}] end`],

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
      `  return ${PF('BT', C)}[${val(o, 3)}]`,
      `end`,
      `R[${val(o, 0)} + 3] = ${g('floor')}((${g('fp.l')} - ${g('fp.i')}) / ${g('fp.s')})`,
    ],

    FORLOOP: (o) => [
      `local ${g('fl.c')} = R[${val(o, 0)} + 3]`,
      `if ${g('fl.c')} > 0 then`,
      `  R[${val(o, 0)} + 3] = ${g('fl.c')} - 1`,
      `  R[${val(o, 0)}] = R[${val(o, 0)}] + R[${val(o, 0)} + 2]`,
      `  return ${PF('BT', C)}[${val(o, 3)}]`,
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
      `if R[${val(o, 0)} + 2] == nil then return ${PF('BT', C)}[${val(o, 3)}] end`,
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
    lines.push(`  ${RES} = ${RUNN}(${rec}[1], ${rec}[2], ${at}, ${AD} + 1, ${g('getfenv')}(${fn}))`);
    lines.push(`end`);
    lines.push(`${g('AUDIT')}()`);
    lines.push(`if ${val(o, 3)} == 255 then ${AV} = ${RES} return end`);
    lines.push(`if ${val(o, 3)} ~= 0 then`);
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

  L.push('-- studfuscator :: protected build');
  L.push(`local ${entryName} = (function()`);
  L.push(
    `  local ${g('tonumber')}, ${g('type')}, ${g('error')}, ${g('pairs')}, ${g('select')}, `
    + `${g('tostring')}, ${g('unpack')}, ${g('getfenv')} = `
    + 'tonumber, type, error, pairs, select, tostring, unpack, getfenv',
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
  L.push(`  local ${g('HD')}, ${g('HDREF')} = {}, {}`);
  L.push('');
  L.push('  -- integrity seal');
  L.push(seal.lua.split('\n').map((s) => '  ' + s).join('\n'));
  L.push('');
  L.push(`  local ${g('CALLS')}, ${g('TRIPIDX')} = 0, 1`);
  L.push('  -- runtime guards');
  L.push(checks.lua.split('\n').map((s) => '  ' + s).join('\n'));
  L.push('');
  L.push(`  local ${g('CACHE')} = {}`);
  L.push(`  local ${g('VOID')} = { n = 0 }`);
  L.push(`  local function ${PK}(...) return { n = ${g('select')}('#', ...), ... } end`);
  L.push('');
  L.push('  -- pure Lua 5.1 SHA-256 and HMAC-SHA-256');
  L.push(luaCrypto.generateLuaCrypto('AT').split('\n').map((s) => '  ' + s).join('\n'));
  L.push('');
  L.push('  -- authenticate serialized VM tables before constructing the dispatcher');
  L.push(luaCrypto.generateVMVerifier({
    P: PROTOS, BL: g('BL'), KM: g('KM'), MK: g('MK'), OM, PH: PHYS, FM, BID,
    HD: g('HD'), F, mainSlot: num(shards.mainSlot), FAIL: g('FAIL'),
  }, authKey.toString('hex'), authMac.toString('hex')).split('\n').map((s) => '  ' + s).join('\n'));

  L.push('');
  L.push(`  local function ${KX}(${g('kn')})`);
  L.push(`    local ${g('kv')} = ${g('CACHE')}[${g('kn')}]`);
  L.push(`    if ${g('kv')} ~= nil then return ${g('kv')} end`);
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
  L.push(`    if ${g('km3')} == 1 then ${g('kv')} = ${g('tonumber')}(${g('ks')}) else ${g('kv')} = ${g('ks')} end`);
  L.push(`    if ${g('kv')} ~= nil then ${g('CACHE')}[${g('kn')}] = ${g('kv')} end`);
  L.push(`    return ${g('kv')}`);
  L.push(`  end`);
  L.push('');
  L.push(`  local ${RUN}, ${RUNN}, ${MKC}, ${VMF}`);
  L.push('');
  L.push('  -- dispatch table (fresh opcode numbers, fresh operand slots)');

  const opArgs = [0, 1, 2, 3].map((k) => g(`arg.${k}`));
  for (const op of OP_NAMES) {
    const body = bodies[op];
    if (!body) throw new Error(`internal error: missing VM handler for ${op}`);
    const roles = OPS[op].roles;
    const dec = [];
    for (let k = 0; k < 4; k++) dec.push(roles[k] === 'X' ? null : opArgs[k]);
    L.push('');
    L.push(`  ${g('HD')}[${num(plan.opnums[op])}] = function(${S}, ${opArgs.join(', ')})`);
    L.push(`    local ${R} = ${AR}`);
    L.push(`    local ${C} = ${AP}`);
    for (const lineText of body(dec)) L.push('    ' + lineText);
    L.push('  end');
  }
  L.push(`  for i = 1, #${OM} do ${g('HDREF')}[${OM}[i]] = ${g('HD')}[${OM}[i]] end`);

  L.push('');
  L.push('  -- closure construction');
  const mkP = g('mk.p');
  const mkU = g('mk.u');
  const mkv = g('mk.v');
  L.push(`  ${VMF} = {}`);
  L.push(`  ${MKC} = function(${mkP}, ${mkU})`);
  L.push(`    local ${mkv}`);
  L.push(`    ${mkv} = function(...)`);
  L.push(`      local ${RES} = ${RUNN}(${mkP}, ${mkU}, ${PK}(...), 1, ${g('getfenv')}(${mkv}))`);
  L.push(`      return ${g('unpack')}(${RES}, 1, ${RES}.n)`);
  L.push(`    end`);
  L.push(`    ${VMF}[${mkv}] = { ${mkP}, ${mkU} }`);
  L.push(`    return ${mkv}`);
  L.push(`  end`);
  L.push('');
  L.push('  -- activation factory');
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
  L.push(`  ${RUNN} = function(${prN}, ${uN}, ${vaN}, ${dN}, ${enN})`);
  L.push(`    ${dN} = ${g('DEPTH')}(${dN})`);
  L.push(`    local ${R} = {}`);
  L.push(`    local ${npN} = ${prN}[${F.NP}]`);
  L.push(`    for ${I} = 1, ${npN} do ${R}[${I} - 1] = ${vaN}[${I}] end`);
  L.push(`    local ${vatN} = ${g('VOID')}`);
  L.push(`    if ${prN}[${F.VA}] then`);
  L.push(`      local ${totN} = ${vaN}.n or 0`);
  L.push(`      local ${cntN} = ${totN} - ${npN}`);
  L.push(`      if ${cntN} < 0 then ${cntN} = 0 end`);
  L.push(`      ${vatN} = { n = ${cntN} }`);
  L.push(`      for ${I} = 1, ${cntN} do ${vatN}[${I}] = ${vaN}[${npN} + ${I}] end`);
  L.push(`    end`);
  L.push(
    `    local ${stN} = { ${FIELD.r} = ${R}, ${FIELD.p} = ${prN}, ${FIELD.u} = ${uN}, `
    + `${FIELD.v} = ${g('VOID')}, ${FIELD.e} = ${enN}, ${FIELD.d} = ${dN}, ${FIELD.va} = ${vatN} }`,
  );
  L.push(`    return ${RUN}(${stN})`);
  L.push(`  end`);
  L.push('');
  L.push('  -- instruction decoder: one pass per shard, cached per prototype');
  const DCC = g('DCC');
  const DEC = g('DEC');
  const arrN = g('dec.arr');
  const dci = g('dec.ci');
  const dpr = g('dec.pr');
  const rowN = g('dec.row');
  const jN = g('dec.j');
  const kJ = g('dec.k');
  const bN = g('dec.b');
  const fnN = g('dec.fn');
  L.push(`  local ${DCC} = {}`);
  L.push(`  local function ${DEC}(${dpr}, ${dci})`);
  L.push(`    local ${arrN} = ${dpr}[${F.SH}][${dpr}[${F.CK}][${dci} + 1]]`);
  L.push(`    local ${rowN} = {}`);
  L.push(`    local ${jN} = ${dpr}[${F.N}] - ${dci} * ${dpr}[${F.CS}]`);
  L.push(`    if ${jN} > ${dpr}[${F.CS}] then ${jN} = ${dpr}[${F.CS}] end`);
  L.push(`    for ${kJ} = 0, ${jN} - 1 do`);
  L.push(`      local ${bN} = ${kJ} * ${STRIDE}`);
  L.push(
    `      local ${fnN} = ${g('HD')}[(${num(iw)} * ${arrN}[${bN} + 1] % ${MM} - ${num(ia)}) % ${MM}]`,
  );
  L.push(`      if ${fnN} == nil then ${g('FAIL')}() end`);
  L.push(`      ${rowN}[${bN} + 1] = ${fnN}`);
  for (let k = 0; k < 4; k++) {
    const phys = plan.phys[k];
    const mask = plan.masks[phys];
    L.push(
      `      ${rowN}[${bN} + ${k + 2}] = (${num(mask.inv)} * ${arrN}[${bN} + ${phys + 1}] `
      + `% ${MM} - ${num(mask.add)}) % ${MM}`,
    );
  }
  L.push('    end');
  L.push(`    return ${rowN}`);
  L.push('  end');
  L.push('');
  L.push('  -- interpreter loop');
  const pcN = g('li.pc');
  const limN = g('li.lim');
  const ciN = g('li.ci');
  const offN = g('li.off');
  const csN = g('li.cs');
  const outN = g('li.out');
  const dccN = g('li.dcc');
  const baseN = g('li.base');
  L.push(`  ${RUN} = function(${S})`);
  L.push(`    local ${R} = ${AR}`);
  L.push(`    local ${limN} = ${AP}[${F.N}]`);
  L.push(`    local ${csN} = ${AP}[${F.CS}]`);
  L.push(`    local ${pcN} = 1`);
  L.push(`    local ${dccN} = ${DCC}[${AP}]`);
  L.push(`    if ${dccN} == nil then ${dccN} = {} ${DCC}[${AP}] = ${dccN} end`);
  // pc is tracked both ways: `off`/`ci` stay valid while the instruction stream
  // advances sequentially, and are recomputed only when a jump moves the pc.
  L.push(`    local ${offN}, ${ciN} = 0, 0`);
  L.push(`    local ${rowN}`);
  L.push(`    while ${pcN} <= ${limN} do`);
  L.push(`      if ${rowN} == nil then`);
  L.push(`        ${rowN} = ${dccN}[${ciN} + 1]`);
  L.push(`        if ${rowN} == nil then ${rowN} = ${DEC}(${AP}, ${ciN}) ${dccN}[${ciN} + 1] = ${rowN} end`);
  L.push('      end');
  L.push(`      local ${baseN} = ${offN} * ${STRIDE}`);
  L.push(`      local ${outN} = ${rowN}[${baseN} + 1](${S},`);
  L.push(`        ${rowN}[${baseN} + 2], ${rowN}[${baseN} + 3],`);
  L.push(`        ${rowN}[${baseN} + 4], ${rowN}[${baseN} + 5])`);
  L.push(`      if ${outN} == nil then`);
  L.push(`        ${pcN} = ${pcN} + 1`);
  L.push(`        ${offN} = ${offN} + 1`);
  L.push(`        if ${offN} >= ${csN} then ${offN} = 0 ${ciN} = ${ciN} + 1 ${rowN} = nil end`);
  L.push(`      elseif ${g('type')}(${outN}) == 'table' then return ${outN}`);
  L.push(`      else`);
  L.push(`        ${pcN} = ${outN}`);
  L.push(`        ${offN} = (${pcN} - 1) % ${csN}`);
  L.push(`        ${ciN} = (${pcN} - 1 - ${offN}) / ${csN}`);
  L.push(`        ${rowN} = nil`);
  L.push('      end');
  L.push(`    end`);
  L.push(`    return ${g('VOID')}`);
  L.push(`  end`);
  L.push('');
  L.push(`  local ${entryFn}`);
  L.push(`  ${entryFn} = function(...)`);
  L.push(`    local ${RES} = ${RUNN}(${PROTOS}[${num(shards.mainSlot)}], {}, ${PK}(...), 1, ${g('getfenv')}(1))`);
  L.push(`    return ${g('unpack')}(${RES}, 1, ${RES}.n)`);
  L.push(`  end`);
  L.push(`  ${g('GUARD')}()`);
  L.push(`  return ${entryFn}`);
  L.push(`end)()`);
  L.push(`return ${entryName}(...)`);

  return { lua: L.join('\n') + '\n', names: { entry: entryName } };
}

module.exports = { generate, STRIDE };
