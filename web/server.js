'use strict';

/**
 * Studfuscator web server.
 *
 * A small HTTP front end over the existing engine in `src/api.js`.  It serves
 * the static page and one JSON endpoint; it never writes user input to disk,
 * never executes Lua, and never starts the Discord bot.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const { Obfuscator, MAX_SOURCE_BYTES } = require('../src/api');

const PUBLIC_DIR = path.join(__dirname, 'public');
const VENDOR_DIR = path.join(__dirname, 'node_modules', 'codemirror');

const MAX_BODY_BYTES = Math.min(MAX_SOURCE_BYTES, 1024 * 1024);
const JOB_TIMEOUT_MS = 60000;
const RATE_WINDOW_MS = 60000;
const RATE_MAX_REQUESTS = 60;

const STATIC_CACHE = 'public, max-age=3600';
const VENDOR_CACHE = 'public, max-age=86400';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** A rate limiter bucket per client address. */
const rateBuckets = new Map();

function rateLimit(address, now) {
  const key = address || 'local';
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) {
    bucket = { startedAt: now, count: 0 };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;

  // Keep the map from growing without bound on a long-running process.
  if (rateBuckets.size > 5000) {
    for (const [name, value] of rateBuckets) {
      if (now - value.startedAt >= RATE_WINDOW_MS) rateBuckets.delete(name);
    }
  }

  return {
    allowed: bucket.count <= RATE_MAX_REQUESTS,
    retryAfter: Math.max(1, Math.ceil((bucket.startedAt + RATE_WINDOW_MS - now) / 1000)),
  };
}

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function setCommonHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'",
  );
}

function sendJson(res, statusCode, payload, extraHeaders) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  res.setHeader('Cache-Control', 'no-store');
  if (extraHeaders) {
    for (const [name, value] of Object.entries(extraHeaders)) res.setHeader(name, value);
  }
  res.end(body);
}

function sendText(res, statusCode, text) {
  const body = String(text);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

/** Resolve a URL path inside `root`, rejecting traversal and absolute escapes. */
function resolveInside(root, requestPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch (err) {
    return null;
  }
  if (decoded.indexOf('\0') !== -1) return null;
  const candidate = path.resolve(root, '.' + path.posix.normalize(decoded));
  const prefix = path.resolve(root) + path.sep;
  if (candidate !== path.resolve(root) && !candidate.startsWith(prefix)) return null;
  return candidate;
}

function contentType(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function sendFile(req, res, filePath, cacheControl) {
  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      sendText(res, 404, 'Not found');
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', contentType(filePath));
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Cache-Control', cacheControl);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) sendText(res, 500, 'Could not read the file');
      else res.destroy();
    });
    stream.pipe(res);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    let tooLarge = false;
    const chunks = [];

    const onData = (chunk) => {
      bytes += chunk.length;
      if (tooLarge) return;
      if (bytes > MAX_BODY_BYTES) {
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
        reject(httpError(413, 'The request body is too large.'));
        return;
      }
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', () => reject(httpError(400, 'The request could not be read.')));
  });
}

/** Map engine/API errors to a safe public status and message. */
function publicFailure(err) {
  const code = err && err.code;

  if (code === 'ERR_EMPTY_SOURCE') {
    return { status: 400, message: 'Enter some Lua or Luau code.' };
  }
  if (code === 'ERR_SOURCE_TOO_LARGE') {
    return {
      status: 413,
      message: `The source is too large. The limit is ${(MAX_BODY_BYTES / (1024 * 1024)).toFixed(1)} MB.`,
    };
  }
  if (code === 'ERR_AMBIGUOUS_LANGUAGE') {
    return {
      status: 400,
      message: 'The source mixes Lua 5.1-only and Luau/Roblox-only runtime features, so its language is ambiguous.',
    };
  }
  if (code === 'ERR_TIMEOUT') {
    return { status: 504, message: 'Obfuscation timed out. Try a smaller file.' };
  }
  if (code === 'ERR_QUEUE_FULL' || code === 'ERR_RATE_LIMIT') {
    return { status: 503, message: 'The server is busy. Try again in a moment.' };
  }
  if (code === 'ERR_SHUTDOWN') {
    return { status: 503, message: 'The server is shutting down.' };
  }

  const detail = String((err && err.message) || '');
  if (/syntax|unexpected|expected|unsupported|not supported|attribute|goto|escape|dialect|Lua 5\.[23]/i.test(detail)) {
    return { status: 400, message: 'The Lua or Luau source could not be parsed.' };
  }
  if (/too large|limit/i.test(detail)) {
    return {
      status: 413,
      message: `The source is too large. The limit is ${(MAX_BODY_BYTES / (1024 * 1024)).toFixed(1)} MB.`,
    };
  }
  return { status: 500, message: 'Obfuscation failed. Please try again.' };
}

async function handleObfuscate(req, res, pool) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, error: 'Method not allowed.' }, { Allow: 'POST' });
    return;
  }

  const limit = rateLimit(req.socket.remoteAddress, Date.now());
  if (!limit.allowed) {
    sendJson(
      res,
      429,
      { success: false, error: 'Too many requests. Wait a minute and try again.' },
      { 'Retry-After': String(limit.retryAfter) },
    );
    return;
  }

  const type = String(req.headers['content-type'] || '').toLowerCase();
  if (!type.startsWith('application/json')) {
    sendJson(res, 415, { success: false, error: 'Send the code as JSON.' });
    return;
  }

  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    req.resume();
    sendJson(res, 413, { success: false, error: 'The request body is too large.' });
    return;
  }

  let body;
  try {
    body = await readBody(req);
  } catch (err) {
    sendJson(res, err.statusCode || 400, { success: false, error: err.message || 'The request could not be read.' });
    return;
  }

  let payload;
  try {
    payload = JSON.parse(body);
  } catch (err) {
    sendJson(res, 400, { success: false, error: 'Send a JSON object with a "code" field.' });
    return;
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    sendJson(res, 400, { success: false, error: 'Send a JSON object with a "code" field.' });
    return;
  }
  if (typeof payload.code !== 'string') {
    sendJson(res, 400, { success: false, error: 'The "code" field must be a string.' });
    return;
  }
  if (!payload.code.trim()) {
    sendJson(res, 400, { success: false, error: 'Enter some Lua or Luau code.' });
    return;
  }
  if (Buffer.byteLength(payload.code, 'utf8') > MAX_BODY_BYTES) {
    sendJson(res, 413, { success: false, error: 'The source is too large.' });
    return;
  }

  try {
    const result = await pool.run(payload.code, { name: 'input.lua' });
    sendJson(res, 200, {
      success: true,
      language: result.language,
      output: result.code,
    });
  } catch (err) {
    const failure = publicFailure(err);
    if (failure.status >= 500) {
      // Keep server logs free of source text and server paths.
      process.stderr.write(`studfuscator web: ${err && err.code ? err.code : 'ERR_ENGINE'}\n`);
    }
    sendJson(res, failure.status, { success: false, error: failure.message });
  }
}

async function handleRequest(req, res, pool) {
  setCommonHeaders(res);

  let pathname;
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch (err) {
    sendText(res, 400, 'Bad request');
    return;
  }

  if (pathname === '/api/obfuscate') {
    await handleObfuscate(req, res, pool);
    return;
  }

  if (pathname.startsWith('/api/')) {
    sendJson(res, 404, { success: false, error: 'Not found.' });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { success: false, error: 'Method not allowed.' }, { Allow: 'GET, HEAD' });
    return;
  }

  if (pathname === '/') pathname = '/index.html';

  if (pathname.startsWith('/vendor/codemirror/')) {
    const vendorPath = pathname.slice('/vendor/codemirror/'.length);
    const filePath = resolveInside(VENDOR_DIR, '/' + vendorPath);
    if (!filePath) {
      sendText(res, 404, 'Not found');
      return;
    }
    sendFile(req, res, filePath, VENDOR_CACHE);
    return;
  }

  const filePath = resolveInside(PUBLIC_DIR, pathname);
  if (!filePath) {
    sendText(res, 404, 'Not found');
    return;
  }
  const cache = pathname === '/index.html' ? 'no-cache' : STATIC_CACHE;
  sendFile(req, res, filePath, cache);
}

/**
 * Create the server and its obfuscation pool without starting it.
 *
 * @param {object} [options]
 * @param {import('../src/api').Obfuscator} [options.pool]
 * @returns {{server: import('http').Server, pool: object}}
 */
function createServer(options) {
  const opts = options || {};
  const pool = opts.pool || new Obfuscator({
    concurrency: 2,
    timeoutMs: JOB_TIMEOUT_MS,
    maxQueue: 8,
  });

  const server = http.createServer((req, res) => {
    Promise.resolve(handleRequest(req, res, pool)).catch((err) => {
      if (!res.headersSent) {
        sendJson(res, 500, { success: false, error: 'Obfuscation failed. Please try again.' });
      } else {
        res.destroy();
      }
      process.stderr.write(`studfuscator web: ${err && err.code ? err.code : 'ERR_INTERNAL'}\n`);
    });
  });

  server.requestTimeout = 30000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  server.on('close', () => pool.close());

  return { server, pool };
}

function start() {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const { server } = createServer();

  server.on('error', (err) => {
    process.stderr.write(`studfuscator web: could not start (${err.code || 'ERR_LISTEN'})\n`);
    process.exitCode = 1;
  });

  server.listen(port, host, () => {
    const address = server.address();
    const actualPort = address && typeof address === 'object' ? address.port : port;
    process.stdout.write(`Studfuscator web: http://${host}:${actualPort}\n`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  return server;
}

module.exports = {
  createServer,
  start,
  MAX_BODY_BYTES,
  JOB_TIMEOUT_MS,
  RATE_MAX_REQUESTS,
  RATE_WINDOW_MS,
};

if (require.main === module) start();
