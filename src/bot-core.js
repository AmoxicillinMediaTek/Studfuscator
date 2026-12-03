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
 * `.l` + attachment, `.l help`, every rejection - is testable without a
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
  MAX_STEPS: 20,                        // step lines kept in an embed
  PROGRESS_EDIT_MS: 1200,               // embed edit throttle
  MAX_TEMP_AGE_MS: 60 * 60 * 1000,      // stale temp dir sweep
};

/** Extensions accepted for uploads. */
const SUPPORTED_EXTENSIONS = ['.lua', '.luau', '.txt'];

/** Only Discord's own CDN is ever fetched. */
const ALLOWED_HOST_SUFFIXES = ['.discordapp.com', '.discordapp.net'];

const COLORS = { processing: 0x5865f2, success: 0x57f287, error: 0xed4245 };
const SEPARATOR = '\u2501'.repeat(18);
const OUTPUT_NAME = 'obfuscated.lua';
const DIRECT_INPUT_NAME = 'message.lua';

const HELP_TEXT = [
  'Commands:',
  '',
  '.l <code>    Obfuscate direct Lua/Luau text',
  '.l           Obfuscate an attached file',
  '.l help      Show commands; successful builds upload privately to Rubiš',
  '',
  'Supported files:',
  '.lua',
  '.luau',
  '.txt',
  '',
  'Output:',
  'obfuscated.lua',
  '',
  'Supported languages:',
  'Lua 5.1',
  'Roblox Luau',
].join('\n');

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
 *   '.l help' / '.lhelp' -> {kind: 'help'}
 *   '.l'                 -> {kind: 'empty'}
 *   '.load(x)'           -> {kind: 'none'}   (not a command)
 */
function parseCommand(content) {
  if (typeof content !== 'string') return { kind: 'none', body: '' };
  const text = content.trim();
  if (!text.toLowerCase().startsWith(PREFIX)) return { kind: 'none', body: '' };

  const rest = text.slice(PREFIX.length);
  const body = rest.trim();

  // `.l help` and `.lhelp` both ask for help.  Any other command has to be
  // separated by whitespace or a code fence, so `.load()` and friends are
  // never mistaken for a Studfuscator request.
  if (/^help\b/i.test(body)) return { kind: 'help', body: '' };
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

/** Prefer the refreshed CDN url, fall back to the proxy url. */
function pickAttachmentUrl(attachment, suffixes) {
  if (!attachment) return null;
  const candidates = [attachment.url, attachment.proxyURL, attachment.proxy_url];
  for (const candidate of candidates) {
    if (candidate && isAllowedUrl(candidate, suffixes)) return String(candidate);
  }
  return null;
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

  const url = pickAttachmentUrl(attachment, suffixes);
  if (!url) {
    return { ok: false, name, reason: 'Refused to download the attachment: not a Discord CDN URL.' };
  }

  return { ok: true, name, url, size };
}

/** Pick the first supported attachment of a message. */
function pickAttachment(attachments, limits, suffixes) {
  const list = attachments == null ? [] : Array.from(attachments);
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

/** Raw Discord embed payload for `.l help`. */
function helpEmbed() {
  return {
    title: 'Studfuscator Discord Bot',
    color: COLORS.processing,
    description: HELP_TEXT,
  };
}

/** `['Minifying source']` -> `['[+] Minifying source']`, capped. */
function stepLines(steps, max) {
  const list = (steps || []).filter((line) => typeof line === 'string' && line.trim().length > 0);
  const limit = max || LIMITS.MAX_STEPS;
  const shown = list.slice(0, limit).map((line) => `[+] ${line}`);
  if (list.length > limit) shown.push(`[+] \u2026 and ${list.length - limit} more`);
  return shown;
}

/** Status embed shown while the engine is running. */
function processingEmbed(info) {
  const data = info || {};
  const lines = [
    SEPARATOR,
    '',
    'Status: Processing',
    `Language: ${data.language || 'detecting...'}`,
    `Input: ${clamp(redact(data.input || 'direct message'), 80)}`,
    '',
  ];
  const steps = stepLines(data.steps, data.maxSteps);
  if (steps.length) lines.push(...steps, '');
  lines.push('Please wait...');
  return {
    title: 'Studfuscator',
    color: COLORS.processing,
    description: clamp(lines.join('\n'), 4000),
  };
}

/** Final embed: the build succeeded and the file is attached. */
function successEmbed(info) {
  const data = info || {};
  const stats = data.stats || {};
  const lines = [
    SEPARATOR,
    '',
    'Status: Successfully obfuscated',
    `Language: ${data.language || 'Lua 5.1'}`,
    `Output: ${OUTPUT_NAME}`,
    'Protection: All enabled',
  ];
  const steps = stepLines(data.steps, data.maxSteps);
  if (steps.length) lines.push('', ...steps);
  lines.push('', 'Your obfuscated file is attached.');
  if (data.rubis && data.rubis.url) {
    lines.push('', 'Rubiš upload: Successful', `Rubiš Link: ${data.rubis.url}`);
  } else {
    lines.push('', 'Rubiš upload: Failed; local obfuscation succeeded.', `Reason: ${clamp(redact(data.rubisError || 'Unknown upload error.'), 300)}`);
  }

  const fields = [];
  if (stats.instructions) fields.push({ name: 'Instructions', value: String(stats.instructions), inline: true });
  if (stats.constants) fields.push({ name: 'Constants', value: String(stats.constants), inline: true });
  if (stats.chunks) fields.push({ name: 'VM shards', value: String(stats.chunks), inline: true });
  if (data.bytes) fields.push({ name: 'Size', value: humanBytes(data.bytes), inline: true });

  const embed = {
    title: 'Studfuscator',
    color: COLORS.success,
    description: clamp(lines.join('\n'), 4000),
  };
  if (fields.length) embed.fields = fields;
  return embed;
}

/** Failure embed.  `reason` is always shown to the user, so always redacted. */
function errorEmbed(reason, info) {
  const data = info || {};
  const lines = [
    SEPARATOR,
    '',
    `Status: ${data.status || 'Failed'}`,
  ];
  if (data.language) lines.push(`Language: ${data.language}`);
  if (data.input) lines.push(`Input: ${clamp(redact(data.input), 80)}`);
  lines.push('', 'Reason:', clamp(redact(reason || 'Unknown error.'), 1500), '', data.hint || 'Please check your source and try again.');
  return {
    title: 'Studfuscator',
    color: COLORS.error,
    description: clamp(lines.join('\n'), 4000),
  };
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

/**
 * Download an attachment with a hard size cap and a timeout.
 *
 * Both are enforced twice: the declared `content-length` is checked before a
 * byte is read, and the streamed body is counted while it arrives, so a
 * missing or lying header cannot get past the limit.
 */
async function downloadAttachment(url, options) {
  const opts = options || {};
  const maxBytes = opts.maxBytes || LIMITS.MAX_FILE_BYTES;
  const timeoutMs = opts.timeoutMs || LIMITS.DOWNLOAD_TIMEOUT_MS;
  const suffixes = opts.allowedHostSuffixes || ALLOWED_HOST_SUFFIXES;
  const fetchImpl = opts.fetchImpl || globalThis.fetch;

  if (!isAllowedUrl(url, suffixes)) {
    throw coreError('ERR_BAD_URL', 'Refused to download a non-Discord URL.');
  }
  if (typeof fetchImpl !== 'function') {
    throw coreError('ERR_NO_FETCH', 'No fetch implementation is available in this Node.js runtime.');
  }

  const controller = new AbortController();
  let fatal = null;
  const timer = setTimeout(() => {
    fatal = coreError('ERR_DOWNLOAD_TIMEOUT', `The download timed out after ${timeoutMs} ms.`);
    controller.abort();
  }, timeoutMs);
  if (timer.unref) timer.unref();

  try {
    const res = await fetchImpl(url, { signal: controller.signal, redirect: 'follow' });
    if (!res || typeof res.ok !== 'boolean') {
      throw coreError('ERR_DOWNLOAD', 'The attachment download returned an unusable response.');
    }
    if (!res.ok) {
      throw coreError('ERR_DOWNLOAD', `The attachment could not be downloaded (HTTP ${res.status}).`);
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
      throw coreError('ERR_DOWNLOAD', 'The attachment response had no body.');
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
    throw coreError('ERR_DOWNLOAD', `The attachment could not be downloaded (${redact(err && err.message)}).`);
  } finally {
    clearTimeout(timer);
  }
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
  const download = opts.download || ((url, o) => downloadAttachment(url, o));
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

    if (command.kind === 'help') {
      report.ok = true;
      report.embed = helpEmbed();
      await send(adapters, report.embed);
      return report;
    }

    // ---- what are we obfuscating? -------------------------------------
    const picked = pickAttachment(message.attachments, limits, opts.allowedHostSuffixes);
    let source = null;
    let inputName = DIRECT_INPUT_NAME;
    let inputLabel = 'direct message';
    let fromFile = false;

    if (picked) {
      fromFile = true;
      const check = picked.valid;
      if (!check.ok) {
        report.reason = check.reason;
        report.embed = errorEmbed(check.reason, { input: picked.attachment && (picked.attachment.name || '') });
        await send(adapters, report.embed);
        return report;
      }
      inputName = check.name;
      inputLabel = check.name;
      report.input = check.name;
    } else if (command.kind === 'empty') {
      const reason = 'Nothing to obfuscate. Send code after the prefix (`.l print("hi")`) or attach a `.lua`, `.luau` or `.txt` file and send `.l`.';
      report.reason = reason;
      report.embed = errorEmbed(reason, {
        status: 'No input',
        hint: 'Send `.l help` for the full command list.',
      });
      await send(adapters, report.embed);
      return report;
    } else {
      source = stripFence(command.body);
      const check = validateTextSource(source, limits);
      if (!check.ok) {
        report.reason = check.reason;
        report.embed = errorEmbed(check.reason);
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
      report.embed = errorEmbed(reason, { status: 'Rate limited', input: inputLabel });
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
        const bytes = await download(picked.valid.url, {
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
        language = detect(source, { name: inputName }).language;
      } catch (err) {
        language = null; // the engine will report the syntax error precisely
      }
      report.language = language;

      const label = language === 'luau' ? 'Luau' : (language === 'lua' ? 'Lua 5.1' : 'detecting...');
      handle = await send(adapters, processingEmbed({ language: label, input: inputLabel, steps }));

      inFlight.set(report.userId || 'anonymous', (inFlight.get(report.userId || 'anonymous') || 0) + 1);
      let lastEdit = 0;
      let result;
      try {
        result = await obfuscate(source, {
          name: inputName,
          timeoutMs: limits.JOB_TIMEOUT_MS,
          onProgress: (line) => {
            steps.push(line);
            const now = Date.now();
            if (handle && now - lastEdit >= limits.PROGRESS_EDIT_MS) {
              lastEdit = now;
              void edit(adapters, handle, processingEmbed({
                language: label, input: inputLabel, steps, maxSteps: limits.MAX_STEPS,
              }));
            }
          },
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
      try {
        rubisResult = await uploadScrap({
          content: result.code,
          title: `Studfuscator ${result.language === 'luau' ? 'Luau' : 'Lua 5.1'} obfuscated.lua`,
          visibility: 'private',
        });
        report.rubis = rubisResult;
      } catch (err) {
        rubisError = redact(err && err.message ? err.message : 'Rubiš upload failed.');
        report.rubisError = rubisError;
      }

      const embed = successEmbed({
        language: result.language === 'luau' ? 'Luau' : 'Lua 5.1',
        stats: result.stats,
        bytes: data.length,
        steps,
        rubis: rubisResult,
        rubisError,
        maxSteps: limits.MAX_STEPS,
      });
      report.embed = embed;
      await edit(adapters, handle, embed, report.attachment);

      report.ok = true;
      logger('info', `obfuscated ${inputLabel} (${humanBytes(data.length)}) for ${report.userId || 'anonymous'}`);
      return report;
    } catch (err) {
      const reason = redact((err && err.message) ? err.message : String(err));
      report.reason = reason;
      report.embed = errorEmbed(reason, { input: inputLabel, language: report.language === 'luau' ? 'Luau' : (report.language === 'lua' ? 'Lua 5.1' : null) });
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
  HELP_TEXT,
  parseCommand,
  stripFence,
  sanitizeFilename,
  extensionOf,
  isSupportedFile,
  isAllowedUrl,
  pickAttachmentUrl,
  pickAttachment,
  validateTextSource,
  validateAttachment,
  helpEmbed,
  processingEmbed,
  successEmbed,
  errorEmbed,
  payload,
  stepLines,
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
