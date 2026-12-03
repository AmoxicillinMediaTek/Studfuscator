'use strict';

const crypto = require('node:crypto');
const { hmacSha256, verifyHmacSha256 } = require('./hmac');

function canonical(value) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return { bytes: Buffer.from(value).toString('hex') };
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const result = {};
    for (const key of Object.keys(value).sort()) result[key] = canonical(value[key]);
    return result;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('non-finite payload number');
  if (value === undefined || typeof value === 'function' || typeof value === 'bigint') {
    throw new TypeError('unsupported payload value');
  }
  return value;
}

function serialize(value) { return Buffer.from(JSON.stringify(canonical(value)), 'utf8'); }

function encodeVM(vm) {
  const parts = [];
  const put = (n) => {
    if (!Number.isSafeInteger(n) || n < 0 || n > 0xffffffff) throw new TypeError('VM payload contains invalid integer');
    const b = Buffer.allocUnsafe(4); b.writeUInt32BE(n); parts.push(b);
  };
  put(vm.protos.length);
  for (const p of vm.protos) {
    put(p.chunks.length);
    for (const c of p.chunks) { put(c.key); put(c.words.length); for (const w of c.words) put(w); }
    put(p.chunkSize); put(p.n);
    const bt = p.bt.slice().sort((a, b) => a[0] - b[0]); put(bt.length);
    for (const e of bt) { put(e[0]); put(e[1]); }
    put(p.upvals.length); for (const u of p.upvals) { put(u.kind); put(u.idx); }
    put(p.nparams); put(p.isVararg ? 1 : 0);
  }
  put(vm.blob.length); for (const x of vm.blob) put(x);
  put(vm.meta.length); for (const x of vm.meta) put(x);
  put(vm.masks.length); for (const m of vm.masks) { put(m.mul); put(m.inv); put(m.add); }
  put(vm.phys.length); for (const x of vm.phys) put(x);
  put(vm.opcodes.length); for (const x of vm.opcodes) put(x);
  put(vm.fields.length); for (const x of vm.fields) put(x);
  put(vm.mainSlot);
  put(vm.buildId.length); for (const x of vm.buildId) put(x);
  put(vm.dispatchKeys.length); for (const x of vm.dispatchKeys.slice().sort((a, b) => a - b)) put(x);
  return Buffer.concat(parts);
}

function authenticateVM(vm, key = crypto.randomBytes(32)) {
  const payload = encodeVM(vm);
  return { key: Buffer.from(key).toString('hex'), mac: hmacSha256(key, payload).toString('hex') };
}

function authenticate(value, key = crypto.randomBytes(32)) {
  const payload = serialize(value);
  const buildId = crypto.randomBytes(16).toString('hex');
  const authenticated = Buffer.concat([Buffer.from(`${buildId}\0`, 'utf8'), payload]);
  return {
    buildId,
    key: Buffer.from(key).toString('hex'),
    payload: payload.toString('base64'),
    mac: hmacSha256(key, authenticated).toString('hex'),
  };
}

function verify(value, metadata) {
  if (!metadata || typeof metadata.buildId !== 'string' || typeof metadata.key !== 'string'
      || typeof metadata.mac !== 'string') return false;
  let key;
  try { key = Buffer.from(metadata.key, 'hex'); } catch (_) { return false; }
  if (key.length !== 32 || !/^[\da-f]{64}$/i.test(metadata.key)) return false;
  const payload = serialize(value);
  return verifyHmacSha256(key, Buffer.concat([Buffer.from(`${metadata.buildId}\0`), payload]), metadata.mac);
}

const generateIntegrityData = (bytecode) => authenticate({ bytecode });
const generateConstantIntegrity = (constants) => authenticate({ constants });
const generateVMIntegrity = (vmData) => authenticate(vmData);

function generateAntiTamperChecks() {
  return { alwaysEnabled: true, failure: 'controlled-runtime-error' };
}

module.exports = {
  generateIntegrityData,
  generateConstantIntegrity,
  generateVMIntegrity,
  generateAntiTamperChecks,
  canonical,
  serialize,
  authenticate,
  verify,
  encodeVM,
  authenticateVM,
};
