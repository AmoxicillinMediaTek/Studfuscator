'use strict';

const crypto = require('node:crypto');

function decodeHexMac(value) {
  if (typeof value !== 'string' || !/^(?:[0-9a-fA-F]{2}){32}$/.test(value)) {
    throw new TypeError('MAC must be exactly 64 hexadecimal characters');
  }
  return Buffer.from(value, 'hex');
}

function hmacSha256(key, payload) {
  if (!(Buffer.isBuffer(key) || key instanceof Uint8Array)) throw new TypeError('key must be bytes');
  if (!(Buffer.isBuffer(payload) || payload instanceof Uint8Array || typeof payload === 'string')) {
    throw new TypeError('payload must be bytes or a string');
  }
  return crypto.createHmac('sha256', Buffer.from(key)).update(payload).digest();
}

function verifyHmacSha256(key, payload, mac) {
  const expected = hmacSha256(key, payload);
  const actual = Buffer.isBuffer(mac) || mac instanceof Uint8Array
    ? Buffer.from(mac)
    : decodeHexMac(mac);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

module.exports = { hmacSha256, verifyHmacSha256, decodeHexMac };
