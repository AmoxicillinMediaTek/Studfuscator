'use strict';

const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { generateLuaCrypto, generateVMVerifier } = require('../src/lua-crypto-generator');
const { authenticateVM } = require('../src/anti-tamper');

const lua = ['lua5.1', 'lua5', 'lua', 'luajit'].find((bin) => {
  try { execFileSync(bin, ['-v'], { stdio: 'ignore' }); return true; } catch (_) { return false; }
});
if (!lua) throw new Error('Lua 5.1 compatible interpreter required for HMAC tests');

const vm = {
  protos: [{
    chunks: [{ key: 17, words: [2, 11, 23, 37, 41] }], chunkSize: 1, n: 1,
    bt: [[1, 1]], upvals: [{ kind: 0, idx: 2 }], nparams: 0, isVararg: false,
  }],
  blob: [72, 105], meta: [3, 4, 5], masks: [{ mul: 1, inv: 1, add: 0 }],
  phys: [1, 2, 3, 4], opcodes: [7], fields: [1, 2, 3, 4, 5, 6, 7, 8],
  mainSlot: 1, buildId: [1, 2, 3, 4], dispatchKeys: [7],
};
const key = Buffer.from('0b'.repeat(20), 'hex');
const auth = authenticateVM(vm, key);
const fixtures = `
local P={{{[17]={2,11,23,37,41}},{17},1,1,{[1]=1},{{0,2}},0,false}}
local BL=string.char(72,105); local KM={3,4,5}; local MK={{1,1,0}}
local OM={7}; local PH={1,2,3,4}; local FM={1,2,3,4,5,6,7,8}
local BID={1,2,3,4}
local HD={[7]=function() end}
local HDREF={[7]=HD[7]}
local function FAIL() error('Integrity verification failed',0) end
${generateLuaCrypto('AT')}
local function hex(s) return (s:gsub('.',function(c)return string.format('%02x',string.byte(c))end)) end
assert(hex(AT_hmac(string.rep(string.char(11),20),'Hi There'))=='b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7')
assert(hex(AT_hmac('Jefe','what do ya want for nothing?'))=='5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843')
assert(hex(AT_hmac(string.rep(string.char(170),20),string.rep(string.char(221),50)))=='773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe')
assert(#AT_hmac('key','')==32)
`;
const spec = {
  P: 'P', BL: 'BL', KM: 'KM', MK: 'MK', OM: 'OM', PH: 'PH', FM: 'FM', BID: 'BID', HD: 'HD',
  F: { SH: 1, CK: 2, CS: 3, N: 4, BT: 5, UV: 6, NP: 7, VA: 8 },
  mainSlot: '1', FAIL: 'FAIL',
};
const verifier = generateVMVerifier(spec, auth.key, auth.mac);
const dispatchCheck = `local c=0; for _ in pairs(HD) do c=c+1 end; assert(c==#OM,'Integrity verification failed'); for i=1,#OM do assert(type(HD[OM[i]])=='function' and HD[OM[i]]==HDREF[OM[i]],'Integrity verification failed') end`;

function run(mutation = '') {
  const file = path.join(os.tmpdir(), `studfuscator-hmac-${process.pid}-${Math.random()}.lua`);
  const checkedVerifier = verifier.replace('-- VM_AUTHENTICATION_POINT', mutation);
  fs.writeFileSync(file, `${fixtures}\n${checkedVerifier}\n${dispatchCheck}\nprint('AUTH_OK')\n`);
  try { return spawnSync(lua, [file], { encoding: 'utf8' }); }
  finally { fs.unlinkSync(file); }
}

const valid = run();
assert.equal(valid.status, 0, valid.stderr || valid.stdout);
assert.match(valid.stdout, /AUTH_OK/);
const externallyVerified = run("STUDFUSCATOR_VERIFY_HMAC=function(id,payload,mac) return #id==4 and #payload>0 and #mac==32 end");
assert.equal(externallyVerified.status, 0, externallyVerified.stderr || externallyVerified.stdout);
const externalRejected = run('STUDFUSCATOR_VERIFY_HMAC=function() return false end');
assert.notEqual(externalRejected.status, 0);
for (const mutation of [
  'P[1][1][17][1]=99', // instruction
  'OM[1]=8', // opcode mapping
  'BL=string.char(73,105)', // encrypted constant bytes
  'P[1][2][1]=18', // shard index
  'HD[8]=function() end', // dispatch table
  'HD[7]=function() end', // altered dispatch function entry
  'BID[1]=99', // build integrity metadata
  "AT_expected=string.char(0)..AT_expected:sub(2)", // expected MAC
]) {
  const bad = run(mutation);
  assert.notEqual(bad.status, 0, `mutation unexpectedly authenticated: ${mutation}`);
  assert.match(bad.stderr, /Integrity verification failed/);
}
process.stdout.write('generated Lua 5.1 HMAC vectors and tamper tests passed\n');
