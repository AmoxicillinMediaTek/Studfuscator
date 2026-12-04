'use strict';

/**
 * Studfuscator - Discord bot core.
 *
 * Everything that can be decided without a Discord connection lives here:
 * command parsing, input validation, the download guard rails, the embed
 * payloads, the per user cooldown, temporary directory isolation and the job
 * pipeline itself.  `bot.js` is the thin discord.js layer that plugs real
 * messages into `handleMessage()`.
 *
 * Keeping the logic here means the whole request path - `.l print(1)`,
 * `.l` + attachment, every rejection - is testable without a
 * Discord token or a network connection, and there is exactly one
 * implementation of it.
 *
 * This module never executes user source: it only detects the dialect, hands
 * the text to the Studfuscator engine (worker thread) and writes the result.
 */

const os = require('os');
const path = require('path');
const fsp = require('fs/promises');

const api = require('./api');
const rubis = require('./rubis-client');

/** Command prefix. */
const PREFIX = '.l';

/** Every limit the bot enforces, in one place. */
const LIMITS = {
  MAX_FILE_BYTES: 5 * 1024 * 1024,      // uploaded attachment
  MAX_TEXT_BYTES: 100 * 1024,           // `.l <code>`
  DOWNLOAD_TIMEOUT_MS: 15000,           // attachment download
  JOB_TIMEOUT_MS: 120000,               // one obfuscation job
  COOLDOWN_MS: 10000,                   // per user request cooldown
  MAX_CONCURRENT_JOBS: 2,               // worker threads in flight
  MAX_QUEUED_JOBS: 16,                  // waiting jobs before "busy"
  MAX_TEMP_AGE_MS: 60 * 60 * 1000,      // stale temp dir sweep
};

/** Extensions accepted for uploads. */
const SUPPORTED_EXTENSIONS = ['.lua', '.luau', '.txt'];

/** Only Discord's own CDN is ever fetched. */
const ALLOWED_HOST_SUFFIXES = ['.discordapp.com', '.discordapp.net'];

const COLORS = { processing: 0x5865f2, success: 0x57f287, error: 0xed4245 };
const OUTPUT_NAME = 'obfuscated.lua';
const DIRECT_INPUT_NAME = 'message.lua';

/* ------------------------------------------------------------------ *
 * Small helpers
 * ------------------------------------------------------------------ */

/** Build an `Error` carrying a stable machine readable `code`. */
function coreError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/** `512` -> `"512 B"`, `102400` -> `"100 KB"`. */
function humanBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n % 1024 === 0 ? 0 : 1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n % (1024 * 1024) === 0 ? 0 : 1)} MB`;
}

/** Trim `text` to `max` characters, marking the cut. */
function clamp(text, max) {
  const s = text == null ? '' : String(text);
  if (s.length <= max) return s;
  return `${s.slice(0, Math.max(0, max - 1))}\u2026`;
}

/** Discord tokens, `DISCORD_TOKEN=...` lines and signed CDN URLs. */
const TOKEN_SHAPE = /[\w-]{20,}\.[\w-]{6,}\.[\w-]{20,}/g;

/**
 * Strip anything secret out of a string before it can reach a log, an embed
 * or an error message: the bot token, a `DISCORD_TOKEN=...` assignment and
 * the signed query string of an attachment URL.  Everything the bot reports
 * goes through here.
 */
function redact(value) {
  let text = value == null ? '' : String(value);
  text = text.replace(/DISCORD_TOKEN\s*=\s*\S+/gi, 'DISCORD_TOKEN=[redacted]');
  text = text.replace(TOKEN_SHAPE, '[redacted token]');
  text = text.replace(/https?:\/\/\S*discordapp\S*/gi, (raw) => {
    try {
      const url = new URL(raw);
      return `${url.origin}/attachments/...`;
    } catch (err) {
      return '[redacted url]';
    }
  });
  return text;
}

/* ------------------------------------------------------------------ *
 * Command parsing
 * ------------------------------------------------------------------ */

/**
 * Split a message into `{kind, body}`.
 *
 *   '.l print(1)'        -> {kind: 'text', body: 'print(1)'}
 *   '.l ```lua ... ```'  -> {kind: 'text', body: '```lua ... ```'}
 *   '.l help'             -> {kind: 'none'} (ignored)
 *   '.l'                 -> {kind: 'empty'}
 *   '.load(x)'           -> {kind: 'none'}   (not a command)
 */
function parseCommand(content) {
  if (typeof content !== 'string') return { kind: 'none', body: '' };
  const text = content.trim();
  if (!text.toLowerCase().startsWith(PREFIX)) return { kind: 'none', body: '' };

  const rest = text.slice(PREFIX.length);
  const body = rest.trim();

  // Retire the former help command without treating its text as source.
  if (/^help(?:\s|$)/i.test(body)) return { kind: 'none', body: '' };
  // Any command has to be separated by whitespace or a code fence, so
  // `.load()` and friends are never mistaken for a Studfuscator request.
  if (rest.length > 0 && !/^[\s`]/.test(rest)) return { kind: 'none', body: '' };
  if (body.length === 0) return { kind: 'empty', body: '' };
  return { kind: 'text', body };
}

/** Unwrap a Markdown code fence, tolerating a language tag. */
function stripFence(body) {
  const text = String(body == null ? '' : body).trim();
  const tagged = /^```[ \t]*([A-Za-z0-9+#._-]*)[ \t]*\r?\n([\s\S]*?)\r?\n?```$/.exec(text);
  if (tagged) return tagged[2];
  const plain = /^```([\s\S]*)```$/.exec(text);
  if (plain) return plain[1].trim();
  return text;
}

/* ------------------------------------------------------------------ *
 * Validation
 * ------------------------------------------------------------------ */

/**
 * Reduce a client supplied file name to a safe basename.  Path separators,
 * control characters, `..` segments and leading dots are removed, the result
 * is ASCII restricted and capped at 100 characters with the extension kept.
 */
function sanitizeFilename(name, fallback) {
  const base = fallback || DIRECT_INPUT_NAME;
  let s = typeof name === 'string' ? name : '';
  s = s.replace(/\\/g, '/').split('/').pop();
  s = s.replace(/[\u0000-\u001f\u007f]/g, '');
  s = s.replace(/[^A-Za-z0-9._-]+/g, '_');
  s = s.replace(/\.{2,}/g, '.');
  s = s.replace(/^[.\-_]+/, '');
  s = s.replace(/[.\-_]+$/, '');
  if (!s) return base;

  if (s.length > 100) {
    const ext = path.extname(s).slice(0, 10);
    const stem = s.slice(0, s.length - path.extname(s).length);
    s = `${stem.slice(0, Math.max(1, 100 - ext.length))}${ext}`;
  }
  return s;
}

/** Lower case extension of a (client supplied) file name. */
function extensionOf(name) {
  return path.extname(sanitizeFilename(name)).toLowerCase();
}

/** Is this file name one of the supported extensions? */
function isSupportedFile(name) {
  return SUPPORTED_EXTENSIONS.includes(extensionOf(name));
}

/** `true` for https URLs on Discord's CDN. */
function isAllowedUrl(value, suffixes) {
  let url;
  try {
    url = new URL(String(value));
  } catch (err) {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  const allowed = suffixes || ALLOWED_HOST_SUFFIXES;
  return allowed.some((suffix) => host.length > suffix.length && host.endsWith(suffix));
}

/**
 * Every allow-listed URL for an attachment, in the order to try them: the
 * refreshed CDN url first, then the proxy url.  Discord's signed CDN links can
 * fail for reasons outside our control (expiry, regional blocks), so the
 * downloader falls back to the next candidate instead of giving up on the
 * first one.
 */
function pickAttachmentUrls(attachment, suffixes) {
  if (!attachment) return [];
  const candidates = [attachment.url, attachment.proxyURL, attachment.proxy_url];
  const seen = new Set();
  const urls = [];
  for (const candidate of candidates) {
    if (!candidate || !isAllowedUrl(candidate, suffixes)) continue;
    const url = String(candidate);
    if (seen.has(url)) continue;
    seen.add(url);
    urls.push(url);
  }
  return urls;
}

/** First allow-listed URL, or null.  Kept for callers that only need one. */
function pickAttachmentUrl(attachment, suffixes) {
  const urls = pickAttachmentUrls(attachment, suffixes);
  return urls.length ? urls[0] : null;
}

/** Validate the direct-text form (`.l <code>`). */
function validateTextSource(source, limits) {
  const max = (limits || LIMITS).MAX_TEXT_BYTES;
  const text = source == null ? '' : String(source);
  if (text.trim().length === 0) {
    return { ok: false, reason: 'The code is empty.' };
  }
  if (text.indexOf('\u0000') !== -1) {
    return { ok: false, reason: 'The source contains binary data (NUL bytes). Send text Lua or Luau only.' };
  }
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > max) {
    return {
      ok: false,
      reason: `Direct text is limited to ${humanBytes(max)} and this message is ${humanBytes(bytes)}. Upload it as a file instead.`,
    };
  }
  return { ok: true, bytes };
}

/** Validate an attachment: name, declared size and download URL. */
function validateAttachment(attachment, limits, suffixes) {
  const cfg = limits || LIMITS;
  if (!attachment) return { ok: false, reason: 'No attachment found.' };

  const rawName = attachment.name || attachment.filename || '';
  const name = sanitizeFilename(rawName, DIRECT_INPUT_NAME);
  const ext = extensionOf(name);
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    return {
      ok: false,
      name,
      reason: ext
        ? `\`${clamp(redact(rawName), 60)}\` is not a supported file type. Supported: ${SUPPORTED_EXTENSIONS.join(', ')}.`
        : `The attachment has no file extension. Supported: ${SUPPORTED_EXTENSIONS.join(', ')}.`,
    };
  }

  const size = Number(attachment.size || 0);
  if (size > cfg.MAX_FILE_BYTES) {
    return {
      ok: false,
      name,
      reason: `The file is ${humanBytes(size)}; the limit is ${humanBytes(cfg.MAX_FILE_BYTES)}.`,
    };
  }

  const urls = pickAttachmentUrls(attachment, suffixes);
  if (!urls.length) {
    return { ok: false, name, reason: 'Refused to download the attachment: not a Discord CDN URL.' };
  }

  return { ok: true, name, url: urls[0], urls, size };
}

/**
 * Normalise `message.attachments` to a list of attachment objects.
 *
 * discord.js hands over a `Collection`, which extends `Map`: a plain
 * `Array.from()` over it yields `[id, attachment]` pairs, not attachments.
 * Map-like inputs are therefore read through `values()`; arrays and other
 * iterables keep their normal meaning.
 */
function attachmentList(attachments) {
  if (attachments == null) return [];
  if (Array.isArray(attachments)) return attachments;
  if (typeof attachments.values === 'function') return Array.from(attachments.values());
  return Array.from(attachments);
}

/** Pick the first supported attachment of a message. */
function pickAttachment(attachments, limits, suffixes) {
  const list = attachmentList(attachments);
  if (list.length === 0) return null;

  for (const attachment of list) {
    if (isSupportedFile(attachment && (attachment.name || attachment.filename))) {
      return { attachment, valid: validateAttachment(attachment, limits, suffixes) };
    }
  }
  // Nothing supported: report on the first attachment so the user gets a
  // precise reason instead of a generic "no file" error.
  const first = list[0];
  return { attachment: first, valid: validateAttachment(first, limits, suffixes) };
}

/* ------------------------------------------------------------------ *
 * Embeds
 * ------------------------------------------------------------------ */

/** Status embed shown while the engine is running. */
function processingEmbed(info) {
  const data = info || {};
  const lines = [
    'Status: Processing',
    `File: ${clamp(sanitizeFilename(data.input || DIRECT_INPUT_NAME), 80)}`,
    '',
    'Please wait...',
  ];
  return {
    title: 'Studfuscator',
    color: COLORS.processing,
    description: lines.join('\n'),
  };
}

/** Final embed: obfuscation and the private Rubiš upload both succeeded. */
function successEmbed(info) {
  const data = info || {};
  const lines = [
    'Status: Success',
    `Language: ${data.language || 'Lua 5.1'}`,
    `File: ${OUTPUT_NAME}`,
    '',
    'Rubiš:',
    data.rubis && data.rubis.url ? data.rubis.url : '',
  ];
  return {
    title: 'Studfuscator',
    color: COLORS.success,
    description: lines.join('\n'),
  };
}

/** Whitelisted, concise Discord error text; never pass engine messages through. */
function errorEmbed(reason) {
  return {
    title: 'Studfuscator',
    color: COLORS.error,
    description: `Status: Failed\nReason: ${clamp(reason || 'The request could not be completed.', 180)}`,
  };
}

function publicFailureReason(code, detail) {
  if (code === 'ERR_RUBIS_TOO_LARGE') return 'Rubiš could not accept the output size. The obfuscated file is attached.';
  if (typeof code === 'string' && code.startsWith('ERR_RUBIS_')) return 'Rubiš upload failed. The obfuscated file is attached.';
  if (code === 'ERR_TOO_LARGE') return 'The input file is too large.';
  if (code === 'ERR_INVALID_UTF8') return 'The input file must be UTF-8 text.';
  if (code === 'ERR_EMPTY_SOURCE') return 'No source was provided.';
  if (code === 'ERR_DOWNLOAD_TIMEOUT' || code === 'ERR_DOWNLOAD' || code === 'ERR_BAD_URL') {
    const status = /HTTP (\d{3})/.exec(String(detail || ''));
    return status
      ? `The attachment could not be downloaded (HTTP ${status[1]}).`
      : 'The attachment could not be downloaded.';
  }
  if (code === 'ERR_RATE_LIMIT') return 'Please wait before sending another request.';
  if (code === 'ERR_AMBIGUOUS_LANGUAGE') {
    return 'The source mixes Lua 5.1-only and Luau/Roblox-only runtime features, so its language is ambiguous.';
  }

  const message = String(detail || '').toLowerCase();
  if (message.includes('empty')) return 'No source was provided.';
  if (message.includes('supported') || message.includes('extension')) return 'Use a .lua, .luau, or .txt file.';
  if (message.includes('limit') || message.includes('too large')) return 'The input is too large.';
  if (message.includes('discord cdn') || message.includes('attachment')) return 'The attachment could not be downloaded.';
  if (message.includes('syntax') || message.includes('unexpected') || message.includes('expected')) return 'The Lua or Luau source is invalid.';
  return 'The Lua or Luau source could not be processed.';
}

/** Wrap an embed (and optionally a file) as an adapter payload. */
function payload(embed, attachment) {
  const out = { embeds: [embed] };
  if (attachment) out.attachment = attachment;
  return out;
}

/* ------------------------------------------------------------------ *
 * Cooldown
 * ------------------------------------------------------------------ */

/** Per user rate limit: one job per `cooldownMs` window. */
class Cooldown {
  constructor(cooldownMs) {
    this.cooldownMs = typeof cooldownMs === 'number' ? cooldownMs : LIMITS.COOLDOWN_MS;
    this.seen = new Map();
  }

  /** @returns {{allowed: boolean, retryAfterMs: number}} */
  check(userId, now) {
    const at = typeof now === 'number' ? now : Date.now();
    const key = String(userId);
    const last = this.seen.get(key);
    if (last !== undefined && at - last < this.cooldownMs) {
      return { allowed: false, retryAfterMs: this.cooldownMs - (at - last) };
    }
    this.seen.set(key, at);
    if (this.seen.size > 4096) this.prune(at);
    return { allowed: true, retryAfterMs: 0 };
  }

  /** Let a user retry immediately (used when a job never started). */
  reset(userId) {
    this.seen.delete(String(userId));
  }

  prune(now) {
    const at = typeof now === 'number' ? now : Date.now();
    for (const [key, last] of this.seen) {
      if (at - last > this.cooldownMs * 4) this.seen.delete(key);
    }
  }
}

/* ------------------------------------------------------------------ *
 * Download
 * ------------------------------------------------------------------ */

/** Identify the bot to the CDN, like Discord's own HTTP clients do. */
const DOWNLOAD_USER_AGENT = 'DiscordBot (https://github.com/Studfuscator, 1.0)';

/** Status codes that are worth one more try. */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

/** `true` when a failed attempt may succeed on a second request. */
function isRetryable(err) {
  return Boolean(err && err.retryable === true);
}

/**
 * One download attempt with a hard size cap and a timeout.
 *
 * Both are enforced twice: the declared `content-length` is checked before a
 * byte is read, and the streamed body is counted while it arrives, so a
 * missing or lying header cannot get past the limit.
 */
async function fetchAttachment(url, options) {
  const opts = options || {};
  const maxBytes = opts.maxBytes || LIMITS.MAX_FILE_BYTES;
  const timeoutMs = opts.timeoutMs || LIMITS.DOWNLOAD_TIMEOUT_MS;
  const fetchImpl = opts.fetchImpl;
  const headers = opts.headers || {};

  const controller = new AbortController();
  let fatal = null;
  const timer = setTimeout(() => {
    fatal = coreError('ERR_DOWNLOAD_TIMEOUT', `The download timed out after ${timeoutMs} ms.`);
    controller.abort();
  }, timeoutMs);
  if (timer.unref) timer.unref();

  try {
    const res = await fetchImpl(url, { signal: controller.signal, redirect: 'follow', headers });
    if (!res || typeof res.ok !== 'boolean') {
      const err = coreError('ERR_DOWNLOAD', 'The attachment download returned an unusable response.');
      err.retryable = true;
      throw err;
    }
    if (!res.ok) {
      const err = coreError('ERR_DOWNLOAD', `The attachment could not be downloaded (HTTP ${res.status}).`);
      err.retryable = RETRYABLE_STATUS.has(Number(res.status));
      throw err;
    }

    const declared = Number((res.headers && res.headers.get && res.headers.get('content-length')) || 0);
    if (declared > maxBytes) {
      throw coreError('ERR_TOO_LARGE', `The file is ${humanBytes(declared)}; the limit is ${humanBytes(maxBytes)}.`);
    }

    const chunks = [];
    let total = 0;
    if (res.body && typeof res.body[Symbol.asyncIterator] === 'function') {
      for await (const chunk of res.body) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.length;
        if (total > maxBytes) {
          fatal = coreError('ERR_TOO_LARGE', `The file is larger than the ${humanBytes(maxBytes)} limit.`);
          controller.abort();
          break;
        }
        chunks.push(buf);
      }
    } else if (typeof res.arrayBuffer === 'function') {
      const buf = Buffer.from(await res.arrayBuffer());
      total = buf.length;
      if (total > maxBytes) {
        throw coreError('ERR_TOO_LARGE', `The file is ${humanBytes(total)}; the limit is ${humanBytes(maxBytes)}.`);
      }
      chunks.push(buf);
    } else {
      const err = coreError('ERR_DOWNLOAD', 'The attachment response had no body.');
      err.retryable = true;
      throw err;
    }

    if (fatal) throw fatal;
    if (total === 0) throw coreError('ERR_EMPTY_SOURCE', 'The downloaded file is empty.');
    return Buffer.concat(chunks, total);
  } catch (err) {
    if (fatal) throw fatal;
    if (err && err.code) throw err;
    if (err && err.name === 'AbortError') {
      throw coreError('ERR_DOWNLOAD_TIMEOUT', `The download timed out after ${timeoutMs} ms.`);
    }
    const wrapped = coreError('ERR_DOWNLOAD', `The attachment could not be downloaded (${redact(err && err.message)}).`);
    wrapped.retryable = true;
    throw wrapped;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Download an attachment with a hard size cap and a timeout.
 *
 * `target` may be one URL or a list of candidates.  Discord's signed CDN links
 * are refused in some situations (expired signature, proxy/CDN disagreement,
 * a blocked network), so each candidate is tried in order, with one retry for
 * transient failures, before the request is reported as failed.
 *
 * The request identifies itself with a DiscordBot user agent and, when a token
 * is supplied, with `Authorization: Bot ...` - the same credentials the
 * gateway connection uses, which Discord's CDN accepts when a plain anonymous
 * fetch is rejected.
 */
async function downloadAttachment(target, options) {
  const opts = options || {};
  const maxBytes = opts.maxBytes || LIMITS.MAX_FILE_BYTES;
  const timeoutMs = opts.timeoutMs || LIMITS.DOWNLOAD_TIMEOUT_MS;
  const suffixes = opts.allowedHostSuffixes || ALLOWED_HOST_SUFFIXES;
  const fetchImpl = opts.fetchImpl || globalThis.fetch;

  const urls = (Array.isArray(target) ? target : [target])
    .map((value) => String(value == null ? '' : value))
    .filter((value) => isAllowedUrl(value, suffixes));
  if (urls.length === 0) {
    throw coreError('ERR_BAD_URL', 'Refused to download a non-Discord URL.');
  }
  if (typeof fetchImpl !== 'function') {
    throw coreError('ERR_NO_FETCH', 'No fetch implementation is available in this Node.js runtime.');
  }

  const headers = Object.assign(
    { 'user-agent': opts.userAgent || DOWNLOAD_USER_AGENT },
    opts.headers || {},
  );
  const token = opts.token ? String(opts.token) : '';
  if (token) headers.authorization = `Bot ${token}`;

  let lastError = null;
  for (const url of urls) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await fetchAttachment(url, { fetchImpl, maxBytes, timeoutMs, headers });
      } catch (err) {
        lastError = err;
        if (!isRetryable(err)) break;
        // Small backoff before the retry; no timer state leaks between jobs.
        await new Promise((resolve) => { setTimeout(resolve, 150); });
      }
    }
  }
  throw lastError;
}

/* ------------------------------------------------------------------ *
 * Temporary directories
 * ------------------------------------------------------------------ */

/** Assert a path really sits inside `dir` (defence in depth). */
function assertInside(dir, target) {
  const base = path.resolve(dir);
  const full = path.resolve(target);
  if (full !== base && !full.startsWith(base + path.sep)) {
    throw coreError('ERR_PATH_TRAVERSAL', 'Refused a path that escapes the job directory.');
  }
  return full;
}

/** Remove stale job directories left behind by a crash. */
async function cleanStaleTempDirs(tmpRoot, maxAgeMs) {
  const root = tmpRoot || os.tmpdir();
  const maxAge = typeof maxAgeMs === 'number' ? maxAgeMs : LIMITS.MAX_TEMP_AGE_MS;
  let removed = 0;
  let entries = [];
  try {
    entries = await fsp.readdir(root, { withFileTypes: true });
  } catch (err) {
    return 0;
  }
  const now = Date.now();
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('studfuscator-')) continue;
    const full = path.join(root, entry.name);
    try {
      const stat = await fsp.stat(full);
      if (now - stat.mtimeMs < maxAge) continue;
      await fsp.rm(full, { recursive: true, force: true });
      removed += 1;
    } catch (err) {
      /* best effort */
    }
  }
  return removed;
}

/* ------------------------------------------------------------------ *
 * Request handler
 * ------------------------------------------------------------------ */

/**
 * Build the request handler.
 *
 * @param {object} [options]
 *   @param {Function} [options.obfuscate]   engine call, default worker thread
 *   @param {Function} [options.detect]      dialect probe, default detector
 *   @param {Function} [options.download]    attachment fetch
 *   @param {string}   [options.tmpRoot]     where job directories are made
 *   @param {object}   [options.limits]      overrides for `LIMITS`
 *   @param {Function} [options.logger]      `(level, message)` sink
 *   @param {string}   [options.clientId]    the bot's own user id
 *   @param {Cooldown} [options.cooldown]    shared cooldown instance
 * @returns {{handleMessage: Function, cooldown: Cooldown, limits: object,
 *            activeDirs: Set<string>, cleanStaleTempDirs: Function}}
 */
function createHandler(options) {
  const opts = options || {};
  const limits = Object.assign({}, LIMITS, opts.limits || {});
  const obfuscate = opts.obfuscate || ((source, o) => api.obfuscateInWorker(source, o));
  const uploadScrap = opts.uploadScrap || rubis.uploadScrap;
  const detect = opts.detect || ((source, o) => api.detectSource(source, o));
  const downloadToken = opts.token || process.env.DISCORD_TOKEN || null;
  const download = opts.download || ((url, o) => downloadAttachment(url, Object.assign({ token: downloadToken }, o)));
  const tmpRoot = opts.tmpRoot || os.tmpdir();
  const logger = opts.logger || (() => {});
  const cooldown = opts.cooldown || new Cooldown(limits.COOLDOWN_MS);
  const clientId = opts.clientId ? String(opts.clientId) : null;
  const activeDirs = new Set();
  const inFlight = new Map();

  function busyCount() {
    let total = 0;
    for (const n of inFlight.values()) total += n;
    return total;
  }

  /** Reporting helper: never let a Discord API failure escape. */
  const send = async (adapters, embed) => {
    try {
      return await adapters.send(payload(embed));
    } catch (err) {
      logger('error', `send failed: ${redact(err && err.message)}`);
      return null;
    }
  };

  const edit = async (adapters, handle, embed, attachment) => {
    if (!handle) return false;
    try {
      await adapters.edit(handle, payload(embed, attachment));
      return true;
    } catch (err) {
      logger('error', `edit failed: ${redact(err && err.message)}`);
      return false;
    }
  };

  /**
   * Handle one message.  Always resolves; failures are reported to the user
   * as an error embed and in the returned report, never as a throw.
   */
  async function handleMessage(message, adapters) {
    const report = {
      ok: false,
      kind: 'none',
      language: null,
      input: null,
      steps: [],
      warnings: [],
      code: null,
      bytes: 0,
      attachment: null,
      tempDir: null,
      cleanedUp: false,
      embed: null,
      reason: null,
      userId: null,
      ignored: false,
    };

    const author = (message && message.author) || {};
    if (author.bot === true || (clientId && String(author.id) === clientId)) {
      report.ok = true;
      report.ignored = true;
      report.kind = 'ignored';
      return report;
    }
    if (!message || typeof message.content !== 'string' || !adapters) {
      report.ok = true;
      report.ignored = true;
      report.kind = 'ignored';
      return report;
    }

    const command = parseCommand(message.content);
    if (command.kind === 'none') {
      report.ok = true;
      report.ignored = true;
      report.kind = 'ignored';
      return report;
    }

    report.userId = author.id ? String(author.id) : null;
    report.kind = command.kind;

    // ---- what are we obfuscating? -------------------------------------
    const picked = pickAttachment(message.attachments, limits, opts.allowedHostSuffixes);
    let source = null;
    let inputName = DIRECT_INPUT_NAME;
    let inputLabel = DIRECT_INPUT_NAME;
    let fromFile = false;

    if (picked) {
      fromFile = true;
      const check = picked.valid;
      if (!check.ok) {
        report.reason = check.reason;
        logger('warn', `rejected attachment: ${redact(check.reason)}`);
        report.embed = errorEmbed(publicFailureReason(null, check.reason));
        await send(adapters, report.embed);
        return report;
      }
      inputName = check.name;
      inputLabel = check.name;
      report.input = check.name;
    } else if (command.kind === 'empty') {
      const reason = 'No source was provided.';
      report.reason = reason;
      report.embed = errorEmbed(publicFailureReason('ERR_EMPTY_SOURCE'));
      await send(adapters, report.embed);
      return report;
    } else {
      source = stripFence(command.body);
      const check = validateTextSource(source, limits);
      if (!check.ok) {
        report.reason = check.reason;
        report.embed = errorEmbed(publicFailureReason(null, check.reason));
        await send(adapters, report.embed);
        return report;
      }
    }

    // ---- per user cooldown --------------------------------------------
    const gate = cooldown.check(report.userId || 'anonymous');
    if (!gate.allowed) {
      const seconds = Math.ceil(gate.retryAfterMs / 1000);
      const reason = `Rate limited: please wait ${seconds}s before the next obfuscation.`;
      report.reason = reason;
      report.embed = errorEmbed(publicFailureReason('ERR_RATE_LIMIT'));
      await send(adapters, report.embed);
      return report;
    }

    const dir = await fsp.mkdtemp(path.join(tmpRoot, `studfuscator-${(report.userId || 'anon').slice(0, 8)}-`));
    activeDirs.add(dir);
    report.tempDir = dir;

    let handle = null;
    const steps = [];
    try {
      if (fromFile) {
        const bytes = await download(picked.valid.urls || picked.valid.url, {
          maxBytes: limits.MAX_FILE_BYTES,
          timeoutMs: limits.DOWNLOAD_TIMEOUT_MS,
          allowedHostSuffixes: opts.allowedHostSuffixes,
        });
        if (!bytes || bytes.length === 0) throw coreError('ERR_EMPTY_SOURCE', 'The downloaded file is empty.');
        if (bytes.length > limits.MAX_FILE_BYTES) {
          throw coreError('ERR_TOO_LARGE', `The file is ${humanBytes(bytes.length)}; the limit is ${humanBytes(limits.MAX_FILE_BYTES)}.`);
        }
        try {
          source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch (_) {
          throw coreError('ERR_INVALID_UTF8', 'The attached source is not valid UTF-8 text.');
        }
        steps.push(`File received: ${inputName}`);
      } else {
        steps.push('Source received');
      }

      // Keep the bytes on disk inside the job directory: the engine reads
      // files exactly like the CLI does, and the job can be inspected or
      // cleaned up as one unit.
      const sourcePath = assertInside(dir, path.join(dir, inputName));
      await fsp.writeFile(sourcePath, source, 'utf8');

      let language = null;
      try {
        language = detect(source, { filename: inputName }).language;
      } catch (err) {
        language = null; // the engine will report the syntax error precisely
      }
      report.language = language;

      handle = await send(adapters, processingEmbed({ input: inputLabel }));

      inFlight.set(report.userId || 'anonymous', (inFlight.get(report.userId || 'anonymous') || 0) + 1);
      let result;
      try {
        result = await obfuscate(source, {
          name: inputName,
          timeoutMs: limits.JOB_TIMEOUT_MS,
          onProgress: (line) => { steps.push(line); },
        });
      } finally {
        const left = (inFlight.get(report.userId || 'anonymous') || 1) - 1;
        if (left <= 0) inFlight.delete(report.userId || 'anonymous');
        else inFlight.set(report.userId || 'anonymous', left);
      }

      report.language = result.language;
      report.warnings = result.warnings || [];
      report.code = result.code;
      report.bytes = result.bytes || Buffer.byteLength(result.code, 'latin1');
      // The engine steps plus the two lines the bot contributes, in order.
      report.steps = steps.slice();
      steps.push('Obfuscation completed!');

      const outputPath = assertInside(dir, path.join(dir, OUTPUT_NAME));
      await fsp.writeFile(outputPath, result.code, 'utf8');
      const data = await fsp.readFile(outputPath);
      report.attachment = { name: OUTPUT_NAME, data };
      report.bytes = data.length;

      let rubisResult = null;
      let rubisError = null;
      let rubisErrorCode = null;
      try {
        rubisResult = await uploadScrap({
          content: result.code,
          title: `Studfuscator ${result.language} obfuscated.lua`,
          visibility: 'private',
        });
        report.rubis = rubisResult;
      } catch (err) {
        rubisErrorCode = err && err.code;
        rubisError = err && err.message ? err.message : 'Rubiš upload failed.';
        report.rubisError = rubisError;
      }

      const embed = rubisResult
        ? successEmbed({
          language: result.language,
          rubis: rubisResult,
        })
        : errorEmbed(publicFailureReason(rubisErrorCode, rubisError));
      report.embed = embed;
      await edit(adapters, handle, embed, report.attachment);

      report.ok = true;
      logger('info', `obfuscated ${inputLabel} (${humanBytes(data.length)}) for ${report.userId || 'anonymous'}`);
      return report;
    } catch (err) {
      const detail = (err && err.message) ? err.message : String(err);
      const reason = redact(detail);
      report.reason = reason;
      report.embed = errorEmbed(publicFailureReason(err && err.code, detail));
      logger('warn', `job failed for ${report.userId || 'anonymous'}: ${reason}`);
      if (handle) await edit(adapters, handle, report.embed);
      else await send(adapters, report.embed);
      return report;
    } finally {
      // Temporary files never outlive the request, successful or not.
      try {
        await fsp.rm(dir, { recursive: true, force: true });
        report.cleanedUp = true;
      } catch (err) {
        logger('warn', `could not remove ${dir}: ${redact(err && err.message)}`);
      }
      activeDirs.delete(dir);
    }
  }

  return {
    handleMessage,
    cooldown,
    limits,
    activeDirs,
    inFlight: busyCount,
    cleanStaleTempDirs: (root, maxAge) => cleanStaleTempDirs(root || tmpRoot, maxAge),
  };
}

module.exports = {
  PREFIX,
  LIMITS,
  SUPPORTED_EXTENSIONS,
  ALLOWED_HOST_SUFFIXES,
  COLORS,
  OUTPUT_NAME,
  DIRECT_INPUT_NAME,
  parseCommand,
  stripFence,
  sanitizeFilename,
  extensionOf,
  isSupportedFile,
  isAllowedUrl,
  pickAttachmentUrl,
  pickAttachmentUrls,
  attachmentList,
  pickAttachment,
  validateTextSource,
  validateAttachment,
  processingEmbed,
  successEmbed,
  errorEmbed,
  payload,
  Cooldown,
  downloadAttachment,
  assertInside,
  cleanStaleTempDirs,
  createHandler,
  humanBytes,
  clamp,
  redact,
  coreError,
};
