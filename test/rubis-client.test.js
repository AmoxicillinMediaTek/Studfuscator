'use strict';

const assert = require('node:assert/strict');
const { createRubisClient, FREE_PLAN_MAX_BYTES } = require('../src/rubis-client');

function response(status, body, headers) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (headers || {})[name.toLowerCase()] || null },
    json: async () => {
      if (body instanceof Error) throw body;
      return body;
    },
  };
}

async function rejectsCode(promise, code) {
  await assert.rejects(promise, (err) => err.code === code);
}

async function main() {
  const content = '-- UTF-8: Rubiš 🪄\nprint("generated")\n';
  let request;
  const client = createRubisClient({
    fetchImpl: async (url, options) => {
      request = { url: new URL(url), options };
      return response(200, {
        success: true,
        scrapID: 'Scrap_123',
        public: false,
        createdAt: 1,
        modifiedAt: 1,
        raw: 'https://api.rubis.app/v2/scrap/Scrap_123/raw',
        raw_with_key: 'https://api.rubis.app/v2/scrap/Scrap_123/raw?accessKey=secret',
        view: 'https://rubis.app/view/?scrap=Scrap_123',
        view_with_key: 'https://rubis.app/view/?scrap=Scrap_123&key=private-key',
        title: 'Test output',
      });
    },
  });
  const result = await client.uploadScrap({ content, title: 'Test output', visibility: 'private' });
  assert.equal(result.url, 'https://rubis.app/view/?scrap=Scrap_123&key=private-key');
  assert.equal(result.scrapID, 'Scrap_123');
  assert.equal(result.visibility, 'private');
  assert.equal(result.accessKey, 'private-key');
  assert.equal(request.url.origin, 'https://api.rubis.app');
  assert.equal(request.url.pathname, '/v2/scrap');
  assert.equal(request.url.searchParams.get('public'), 'false');
  assert.equal(request.url.searchParams.get('title'), 'Test output');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers['content-type'], 'text/plain; charset=utf-8');
  assert.equal(request.options.body, content);

  const publicClient = createRubisClient({
    fetchImpl: async (url) => {
      assert.equal(new URL(url).searchParams.get('public'), 'true');
      return response(200, { success: true, scrapID: 'pub-1', public: true, view: 'https://rubis.app/view/?scrap=pub-1' });
    },
  });
  assert.equal((await publicClient.uploadScrap({ content, visibility: 'public' })).url, 'https://rubis.app/view/?scrap=pub-1');

  const missingPrivateLink = createRubisClient({ fetchImpl: async () => response(200, { success: true, scrapID: 'x', public: false, view_with_key: 'https://rubis.app/view/?scrap=x' }) });
  await rejectsCode(missingPrivateLink.uploadScrap({ content }), 'ERR_RUBIS_RESPONSE');
  await rejectsCode(client.uploadScrap({ content: 'x'.repeat(FREE_PLAN_MAX_BYTES + 1) }), 'ERR_RUBIS_TOO_LARGE');
  await rejectsCode(client.uploadScrap({ content, visibility: 'listed' }), 'ERR_RUBIS_VISIBILITY');

  for (const [status, code] of [[400, 'ERR_RUBIS_BAD_REQUEST'], [401, 'ERR_RUBIS_AUTH'], [403, 'ERR_RUBIS_AUTH'], [404, 'ERR_RUBIS_ENDPOINT'], [413, 'ERR_RUBIS_TOO_LARGE'], [429, 'ERR_RUBIS_RATE_LIMIT'], [500, 'ERR_RUBIS_SERVER']]) {
    const failing = createRubisClient({ fetchImpl: async () => response(status, null, { 'retry-after': '3' }) });
    await rejectsCode(failing.uploadScrap({ content }), code);
  }
  const limited = createRubisClient({ fetchImpl: async () => response(429, null, { 'retry-after': '3' }) });
  await assert.rejects(limited.uploadScrap({ content }), (err) => err.retryAfter === '3');

  const invalidJson = createRubisClient({ fetchImpl: async () => response(200, new Error('bad json')) });
  await rejectsCode(invalidJson.uploadScrap({ content }), 'ERR_RUBIS_JSON');
  const invalidUrl = createRubisClient({ fetchImpl: async () => response(200, { success: true, scrapID: 'x', public: false, view_with_key: 'https://evil.example/view/?scrap=x&key=k' }) });
  await rejectsCode(invalidUrl.uploadScrap({ content }), 'ERR_RUBIS_RESPONSE');
  const missingId = createRubisClient({ fetchImpl: async () => response(200, { success: true, public: false }) });
  await rejectsCode(missingId.uploadScrap({ content }), 'ERR_RUBIS_RESPONSE');

  const timed = createRubisClient({
    timeoutMs: 5,
    fetchImpl: (_, options) => new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    }),
  });
  await rejectsCode(timed.uploadScrap({ content }), 'ERR_RUBIS_TIMEOUT');

  process.stdout.write('Rubiš client schema, visibility, UTF-8, URL and error tests passed\n');
}

main().catch((err) => { process.stderr.write(`${err.stack || err}\n`); process.exitCode = 1; });
