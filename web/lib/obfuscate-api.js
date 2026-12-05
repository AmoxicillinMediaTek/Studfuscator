'use strict';

/**
 * Shared request handling for the web API.
 *
 * Both the local HTTP server and the Vercel function funnel through here, so
 * validation, limits and public error text stay identical.
 */

// Keep the web request limit independent of which engine copy the function
// loads. The engine's own limit is 5 MB; this is the smaller HTTP limit.
const MAX_BODY_BYTES = 1024 * 1024;

function limitText() {
  return `${(MAX_BODY_BYTES / (1024 * 1024)).toFixed(1)} MB`;
}

/** Validate the parsed JSON body. Returns `{code}` or `{error}`. */
function validatePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { error: { status: 400, message: 'Send a JSON object with a "code" field.' } };
  }
  if (typeof payload.code !== 'string') {
    return { error: { status: 400, message: 'The "code" field must be a string.' } };
  }
  if (!payload.code.trim()) {
    return { error: { status: 400, message: 'Enter some Lua or Luau code.' } };
  }
  if (Buffer.byteLength(payload.code, 'utf8') > MAX_BODY_BYTES) {
    return { error: { status: 413, message: `The source is too large. The limit is ${limitText()}.` } };
  }
  return { code: payload.code };
}

/** Map engine/API errors to a safe public status and message. */
function publicFailure(err) {
  const code = err && err.code;

  if (code === 'ERR_EMPTY_SOURCE') {
    return { status: 400, message: 'Enter some Lua or Luau code.' };
  }
  if (code === 'ERR_SOURCE_TOO_LARGE') {
    return { status: 413, message: `The source is too large. The limit is ${limitText()}.` };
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
    return { status: 413, message: `The source is too large. The limit is ${limitText()}.` };
  }
  return { status: 500, message: 'Obfuscation failed. Please try again.' };
}

/**
 * Validate and obfuscate one payload.
 *
 * @param {object} payload parsed JSON body
 * @param {(code: string) => Promise<{code: string, language: string}>} run
 * @returns {Promise<{status: number, body: object, code?: string}>}
 */
async function obfuscateRequest(payload, run) {
  const checked = validatePayload(payload);
  if (checked.error) {
    return { status: checked.error.status, body: { success: false, error: checked.error.message } };
  }

  try {
    const result = await run(checked.code);
    return {
      status: 200,
      body: { success: true, language: result.language, output: result.code },
    };
  } catch (err) {
    const failure = publicFailure(err);
    return {
      status: failure.status,
      body: { success: false, error: failure.message },
      code: err && err.code ? err.code : 'ERR_ENGINE',
    };
  }
}

module.exports = {
  MAX_BODY_BYTES,
  validatePayload,
  publicFailure,
  obfuscateRequest,
};
