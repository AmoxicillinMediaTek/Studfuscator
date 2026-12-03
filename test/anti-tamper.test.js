'use strict';

const assert = require('node:assert/strict');
const { hmacSha256, verifyHmacSha256 } = require('../src/hmac');
const antiTamper = require('../src/anti-tamper');

// RFC 4231 test cases 1, 2 and 3 (including binary payload and long key).
const vectors = [
  ['0b'.repeat(20), 'Hi There', 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'],
  ['Jefe', 'what do ya want for nothing?', '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'],
  ['aa'.repeat(20), 'dd'.repeat(50), '773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe'],
];
for (const [keyHex, payloadHex, expected] of vectors) {
  const key = /^[0-9a-f]+$/i.test(keyHex) && keyHex.length % 2 === 0 ? Buffer.from(keyHex, 'hex') : Buffer.from(keyHex);
  const payload = payloadHex === 'Hi There' || payloadHex.startsWith('what')
    ? Buffer.from(payloadHex) : Buffer.from(payloadHex, 'hex');
  assert.equal(hmacSha256(key, payload).toString('hex'), expected);
  assert.equal(verifyHmacSha256(key, payload, expected), true);
}

assert.equal(hmacSha256(Buffer.from('k'), Buffer.alloc(0)).length, 32);
assert.equal(verifyHmacSha256(Buffer.from('k'), Buffer.alloc(0), hmacSha256(Buffer.from('k'), Buffer.alloc(0))), true);
assert.throws(() => verifyHmacSha256(Buffer.from('k'), Buffer.alloc(0), 'bad'), /MAC/);
assert.equal(verifyHmacSha256(Buffer.from('wrong'), Buffer.from('x'), hmacSha256(Buffer.from('right'), Buffer.from('x'))), false);

for (const original of [
  { bytecode: [1, 2, 3] },
  { opcodeMap: { ADD: 7 } },
  { constants: ['secret', 12] },
  { shards: [{ key: 4, words: [1, 2] }] },
]) {
  const metadata = antiTamper.authenticate(original, Buffer.alloc(32, 0x5a));
  assert.equal(antiTamper.verify(original, metadata), true);
  const altered = JSON.parse(JSON.stringify(original));
  if (altered.bytecode) altered.bytecode[1] = 9;
  else if (altered.opcodeMap) altered.opcodeMap.ADD = 8;
  else if (altered.constants) altered.constants[0] = 'changed';
  else altered.shards[0].words.reverse();
  assert.equal(antiTamper.verify(altered, metadata), false);
  assert.equal(antiTamper.verify(original, { ...metadata, key: Buffer.alloc(32, 0x5b).toString('hex') }), false);
}

assert.equal(antiTamper.verify({ a: 1 }, { buildId: 'x', key: 'bad', mac: 'bad' }), false);
assert.throws(() => antiTamper.serialize({ x: NaN }), /non-finite/);
process.stdout.write('anti-tamper HMAC tests passed\n');
