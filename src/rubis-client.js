'use strict';

const BASE_URL = 'https://api.rubis.app/v2/';
const VIEW_ORIGIN = 'https://rubis.app';
const DEFAULT_TIMEOUT_MS = 15000;
const FREE_PLAN_MAX_BYTES = 3 * 1024 * 1024;

class RubisError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'RubisError';
    this.code = code;
    if (details) Object.assign(this, details);
  }
}

function safeTitle(value) {
  const title = String(value || 'Studfuscator obfuscated.lua').trim() || 'Studfuscator obfuscated.lua';
  return Array.from(title).slice(0, 64).join('');
}

function errorForStatus(status, retryAfter) {
  if (status === 400) return new RubisError('ERR_RUBIS_BAD_REQUEST', 'Rubiš rejected the scrap request (HTTP 400).');
  if (status === 401 || status === 403) return new RubisError('ERR_RUBIS_AUTH', `Rubiš denied the request (HTTP ${status}).`);
  if (status === 404) return new RubisError('ERR_RUBIS_ENDPOINT', 'Rubiš returned HTTP 404 for the scrap endpoint.');
  if (status === 413) return new RubisError('ERR_RUBIS_TOO_LARGE', 'Rubiš rejected the output because it exceeds the service size limit.');
  if (status === 429) return new RubisError('ERR_RUBIS_RATE_LIMIT', 'Rubiš rate limited the upload.', { retryAfter: retryAfter || null });
  if (status >= 500) return new RubisError('ERR_RUBIS_SERVER', `Rubiš is temporarily unavailable (HTTP ${status}).`);
  return new RubisError('ERR_RUBIS_HTTP', `Rubiš upload failed (HTTP ${status}).`, { status });
}

function validateScrapUrl(value, scrapID, { privateScrap }) {
  let url;
  try { url = new URL(value); } catch (_) {
    throw new RubisError('ERR_RUBIS_RESPONSE', 'Rubiš returned an invalid scrap URL.');
  }
  if (url.protocol !== 'https:' || url.origin !== VIEW_ORIGIN || url.pathname !== '/view/'
      || url.searchParams.get('scrap') !== scrapID) {
    throw new RubisError('ERR_RUBIS_RESPONSE', 'Rubiš returned an unexpected scrap URL.');
  }
  const key = url.searchParams.get('key');
  if (privateScrap && !key) {
    throw new RubisError('ERR_RUBIS_RESPONSE', 'Rubiš did not return the private scrap access link.');
  }
  return { url: url.toString(), accessKey: key || null };
}

function createRubisClient(options) {
  const opts = options || {};
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const baseUrl = opts.baseUrl || BASE_URL;
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS;
  const maxBytes = opts.maxBytes || FREE_PLAN_MAX_BYTES;

  async function uploadScrap({ content, title, visibility } = {}) {
    if (typeof content !== 'string') throw new RubisError('ERR_RUBIS_INPUT', 'Rubiš scrap content must be a string.');
    if (content.length === 0) throw new RubisError('ERR_RUBIS_INPUT', 'Rubiš scrap content is empty.');
    if (typeof fetchImpl !== 'function') throw new RubisError('ERR_RUBIS_FETCH', 'This Node.js runtime does not provide fetch.');

    const mode = visibility === undefined ? 'private' : visibility;
    if (mode !== 'private' && mode !== 'public') {
      throw new RubisError('ERR_RUBIS_VISIBILITY', 'Rubiš visibility must be "private" or "public".');
    }
    const byteLength = Buffer.byteLength(content, 'utf8');
    if (byteLength > maxBytes) {
      throw new RubisError('ERR_RUBIS_TOO_LARGE', `Rubiš scraps are limited to ${maxBytes} bytes on this plan; output is ${byteLength} bytes.`, { maxBytes, byteLength });
    }

    const endpoint = new URL('scrap', baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
    endpoint.searchParams.set('public', mode === 'public' ? 'true' : 'false');
    endpoint.searchParams.set('title', safeTitle(title));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    let result;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'text/plain; charset=utf-8' },
        body: content,
        signal: controller.signal,
      });
      if (!response || typeof response.ok !== 'boolean') {
        throw new RubisError('ERR_RUBIS_RESPONSE', 'Rubiš returned an unusable response.');
      }
      if (!response.ok) {
        const retryAfter = response.headers && response.headers.get && response.headers.get('retry-after');
        throw errorForStatus(response.status, retryAfter);
      }
      try { result = await response.json(); } catch (_) {
        throw new RubisError('ERR_RUBIS_JSON', 'Rubiš returned an invalid JSON response.');
      }
    } catch (err) {
      if (err instanceof RubisError) throw err;
      if (controller.signal.aborted || (err && err.name === 'AbortError')) {
        throw new RubisError('ERR_RUBIS_TIMEOUT', `Rubiš upload timed out after ${timeoutMs} ms.`);
      }
      throw new RubisError('ERR_RUBIS_NETWORK', 'Could not reach Rubiš to upload the generated output.');
    } finally {
      clearTimeout(timer);
    }
    if (!result || result.success !== true || typeof result.scrapID !== 'string' || !result.scrapID.trim()) {
      throw new RubisError('ERR_RUBIS_RESPONSE', 'Rubiš response is missing a successful scrap identifier.');
    }
    const scrapID = result.scrapID.trim();
    if (typeof result.public !== 'boolean' || result.public !== (mode === 'public')) {
      throw new RubisError('ERR_RUBIS_RESPONSE', 'Rubiš returned unexpected scrap visibility.');
    }

    const linkField = mode === 'private' ? result.view_with_key : result.view;
    const link = validateScrapUrl(linkField, scrapID, { privateScrap: mode === 'private' });
    return {
      scrapID,
      url: link.url,
      visibility: mode,
      accessKey: link.accessKey,
      title: typeof result.title === 'string' ? result.title : safeTitle(title),
    };
  }

  return { uploadScrap };
}

const defaultClient = createRubisClient();
function uploadScrap(options) { return defaultClient.uploadScrap(options); }

module.exports = {
  uploadScrap,
  createRubisClient,
  RubisError,
  BASE_URL,
  FREE_PLAN_MAX_BYTES,
};
