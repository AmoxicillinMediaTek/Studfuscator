#!/usr/bin/env node
'use strict';

/**
 * Studfuscator web smoke test.
 *
 *   node test/run-web-tests.js
 *
 * Starts the web server on an ephemeral port and drives the real HTTP surface:
 * static files, the JSON endpoint, the engine-backed success path, every
 * public error, and a few security checks. It never touches the network and
 * never executes submitted Lua.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const { createServer } = require('../web/dev-server');

const ROOT = path.join(__dirname, '..');
const failures = [];

function report(label, ok, detail) {
  process.stdout.write(`  ${ok ? '[ok]  ' : '[FAIL]'} ${label}${detail ? ` - ${detail}` : ''}\n`);
  if (!ok) failures.push({ label, detail });
}

function request(port, method, urlPath, body, headers) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(body);
    const req = http.request({
      host: '127.0.0.1',
      port,
      method,
      path: urlPath,
      headers: Object.assign(
        payload ? { 'Content-Length': payload.length } : {},
        headers || {},
      ),
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function json(result) {
  try {
    return JSON.parse(result.body);
  } catch (err) {
    return null;
  }
}

async function main() {
  const { server } = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;

  try {
    const index = await request(port, 'GET', '/');
    report('serves the page',
      index.status === 200
      && /Studfuscator/.test(index.body)
      && /Lua &amp; Luau Obfuscator/.test(index.body),
      `${index.status} ${index.headers['content-type']}`);

    report('page has the controls',
      /id="obfuscate"/.test(index.body)
      && /id="copy"/.test(index.body)
      && /id="download"/.test(index.body)
      && /id="output"/.test(index.body));

    const css = await request(port, 'GET', '/style.css');
    report('serves the stylesheet', css.status === 200 && css.headers['content-type'].startsWith('text/css'));

    const app = await request(port, 'GET', '/app.js');
    report('client posts to the endpoint and downloads obfuscated.lua',
      app.status === 200
      && app.body.includes('/api/obfuscate')
      && app.body.includes('obfuscated.lua'),
      `${app.status}`);

    const vendor = path.join(ROOT, 'web', 'node_modules', 'codemirror', 'lib', 'codemirror.js');
    if (fs.existsSync(vendor)) {
      const cm = await request(port, 'GET', '/vendor/codemirror/lib/codemirror.js');
      report('serves the vendored editor', cm.status === 200 && cm.body.length > 1000, `${cm.status}`);
    } else {
      report('skips the vendored editor check (not installed)', true);
    }

    const universal = await request(port, 'POST', '/api/obfuscate',
      JSON.stringify({ code: 'print("Hello World")' }),
      { 'Content-Type': 'application/json' });
    const universalJson = json(universal);
    report('obfuscates universal source',
      universal.status === 200
      && universalJson && universalJson.success === true
      && universalJson.language === 'Universal (Lua/Luau)'
      && typeof universalJson.output === 'string'
      && universalJson.output.startsWith('-- [{studfuscator | .gg/KKDyJPCvXz}]')
      && universalJson.output.split('\n').length === 3,
      universalJson ? `${universalJson.language}, ${universalJson.output.length} bytes` : universal.body);

    const luau = await request(port, 'POST', '/api/obfuscate',
      JSON.stringify({ code: 'local x: number = 1\nprint(x)' }),
      { 'Content-Type': 'application/json' });
    const luauJson = json(luau);
    report('obfuscates Luau source',
      luau.status === 200 && luauJson && luauJson.success === true && luauJson.language === 'Luau',
      luauJson ? luauJson.language : luau.body);

    const empty = await request(port, 'POST', '/api/obfuscate',
      JSON.stringify({ code: '   ' }),
      { 'Content-Type': 'application/json' });
    report('rejects empty input',
      empty.status === 400 && json(empty) && json(empty).success === false,
      `${empty.status} ${empty.body}`);

    const syntax = await request(port, 'POST', '/api/obfuscate',
      JSON.stringify({ code: 'local = 1' }),
      { 'Content-Type': 'application/json' });
    const syntaxJson = json(syntax);
    report('rejects invalid syntax without leaking internals',
      syntax.status === 400
      && syntaxJson && syntaxJson.success === false
      && !/at |server\.js|\\|\/data\/|\/home\//.test(syntaxJson.error),
      `${syntax.status} ${syntax.body}`);

    const wrongType = await request(port, 'POST', '/api/obfuscate',
      JSON.stringify({ code: 42 }),
      { 'Content-Type': 'application/json' });
    report('validates the code field type', wrongType.status === 400, `${wrongType.status}`);

    const badContentType = await request(port, 'POST', '/api/obfuscate', 'print(1)', { 'Content-Type': 'text/plain' });
    report('requires JSON', badContentType.status === 415, `${badContentType.status}`);

    const badMethod = await request(port, 'GET', '/api/obfuscate');
    report('rejects the wrong method', badMethod.status === 405, `${badMethod.status}`);

    const traversal = await request(port, 'GET', '/../package.json');
    report('blocks path traversal', traversal.status === 404, `${traversal.status}`);

    const missing = await request(port, 'GET', '/does-not-exist.css');
    report('returns 404 for unknown files', missing.status === 404, `${missing.status}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  if (failures.length === 0) {
    process.stdout.write('web: all checks passed\n');
    return 0;
  }
  process.stdout.write(`web: ${failures.length} check(s) failed\n`);
  return 1;
}

if (require.main === module) {
  main().then((code) => process.exit(code)).catch((err) => {
    process.stderr.write(`web test error: ${err && err.message ? err.message : err}\n`);
    process.exit(1);
  });
}

module.exports = { main };
