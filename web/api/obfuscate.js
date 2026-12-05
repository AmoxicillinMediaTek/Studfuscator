'use strict';

/**
 * Vercel serverless entry point for `POST /api/obfuscate`.
 *
 * It runs the same engine as the local server (`src/api.js`) in the function
 * process. No worker threads, no temporary files and no Discord bot.
 */

const { obfuscate } = require('../../src/api');
const { obfuscateRequest, MAX_BODY_BYTES } = require('../lib/obfuscate-api');

const RATE_WINDOW_MS = 60000;
const RATE_MAX_REQUESTS = 60;
const buckets = new Map();

function rateLimit(key, now) {
  let bucket = buckets.get(key);
  if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) {
    bucket = { startedAt: now, count: 0 };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (buckets.size > 5000) {
    for (const [name, value] of buckets) {
      if (now - value.startedAt >= RATE_WINDOW_MS) buckets.delete(name);
    }
  }
  return {
    allowed: bucket.count <= RATE_MAX_REQUESTS,
    retryAfter: Math.max(1, Math.ceil((bucket.startedAt + RATE_WINDOW_MS - now) / 1000)),
  };
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];

    const onData = (chunk) => {
      size += chunk.length;
      if (tooLarge) return;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        req.removeListener('data', onData);
        req.resume();
        return;
      }
      chunks.push(chunk);
    };

    req.on('data', onData);
    req.on('end', () => {
      if (tooLarge) {
        reject(Object.assign(new Error('too large'), { statusCode: 413 }));
        return;
      }
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', () => reject(Object.assign(new Error('read failed'), { statusCode: 400 })));
  });
}

async function parsePayload(req) {
  let body = req.body;

  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch (err) {
      const error = new Error('bad json');
      error.statusCode = 400;
      throw error;
    }
  }
  if (body && typeof body === 'object' && !Array.isArray(body)) return body;

  if (req.readableEnded || req.complete) {
    const error = new Error('empty body');
    error.statusCode = 400;
    throw error;
  }

  const raw = await readRawBody(req);
  try {
    return JSON.parse(raw);
  } catch (err) {
    const error = new Error('bad json');
    error.statusCode = 400;
    throw error;
  }
}

function send(res, status, payload) {
  const payloadBody = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(payloadBody));
  res.setHeader('Cache-Control', 'no-store');
  res.end(payloadBody);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    send(res, 405, { success: false, error: 'Method not allowed.' });
    return;
  }

  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const address = forwarded || (req.socket && req.socket.remoteAddress) || 'unknown';
  const limit = rateLimit(address, Date.now());
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    send(res, 429, { success: false, error: 'Too many requests. Wait a minute and try again.' });
    return;
  }

  const type = String(req.headers['content-type'] || '').toLowerCase();
  if (!type.startsWith('application/json')) {
    send(res, 415, { success: false, error: 'Send the code as JSON.' });
    return;
  }

  let payload;
  try {
    payload = await parsePayload(req);
  } catch (err) {
    if (err.statusCode === 413) {
      send(res, 413, { success: false, error: 'The request body is too large.' });
    } else {
      send(res, 400, { success: false, error: 'Send a JSON object with a "code" field.' });
    }
    return;
  }

  const outcome = await obfuscateRequest(payload, (code) => obfuscate(code, { name: 'input.lua' }));
  if (outcome.status >= 500) {
    process.stderr.write(`studfuscator web: ${outcome.code || 'ERR_ENGINE'}\n`);
  }
  send(res, outcome.status, outcome.body);
};
