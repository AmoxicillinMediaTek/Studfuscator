#!/usr/bin/env node
'use strict';

/**
 * Studfuscator Discord bot workflow.
 *
 *   node test/run-bot-tests.js
 *
 * The bot has two layers: `src/bot-core.js`, where every decision that does
 * not need a Discord connection lives, and `bot.js`, the thin discord.js
 * transport.  This suite drives the core directly and the transport with a
 * stub client, so the whole request path is covered without a token, without
 * a gateway and without a network:
 *
 *   1. helper behaviour - command parsing, code fences, file name
 *      sanitising, URL allow listing, size/type validation, cooldown,
 *      secret redaction and path containment,
 *   2. the attachment downloader - size caps (declared and streamed),
 *      timeouts, HTTP failures, non-Discord URLs and an empty body,
 *   3. `.l <code>` end to end through the real engine in a worker thread:
 *      embed content, step order, the attached `obfuscated.lua`, and the
 *      output actually running on a stock Lua interpreter,
 *   4. `.l` plus an attached `.lua` / `.luau` file, including a hostile file
 *      name,
 *   5. every rejection path: no input, oversize text, oversize upload,
 *      unsupported extension, non-CDN URL, download failure, syntax error -
 *      each reports a reason, edits the embed and leaves no temp files,
 *   6. per-user isolation and concurrent requests, per-user cooldown,
 *   7. the discord.js layer: token handling (the token never reaches a log),
 *      adapter payloads, startup and shutdown,
 *   8. `src/api.js` - the reusable entry point used by both the bot and any
 *      other caller, and the `studfuscator.js` CLI alias keeping `npm start`
 *      identical to `node cli.js`.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const core = require('../src/bot-core');
const api = require('../src/api');
const { WATERMARK, obfuscate } = require('../cli.js');
const bot = require('../bot.js');
const { detect } = require('../src/language-detector');
const { Transpiler } = require('../src/luau-transpiler');

const ROOT = path.join(__dirname, '..');
const CASES = path.join(ROOT, 'test', 'cases');
const INTERPRETERS = ['lua5.1', 'lua5', 'lua'];

const failures = [];

function fail(what, detail) {
  failures.push({ what, detail });
  process.stdout.write(`  [FAIL] ${what}\n`);
  if (detail) process.stdout.write(`         ${String(detail).split('\n').slice(0, 6).join('\n         ')}\n`);
}

function report(label, ok, detail) {
  process.stdout.write(`  ${ok ? '[ok]  ' : '[FAIL]'} ${label}${detail ? ` - ${detail}` : ''}\n`);
  if (!ok) failures.push({ what: label, detail });
  return ok;
}

function findInterpreter() {
  for (const name of INTERPRETERS) {
    const probe = spawnSync(name, ['-v'], { encoding: 'utf8' });
    const text = `${probe.stdout || ''}${probe.stderr || ''}`;
    if (!probe.error && /Lua/i.test(text)) return { name, version: text.trim().split('\n')[0] };
  }
  return null;
}

function run(program, args, options) {
  return spawnSync(program, args, Object.assign({
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 64 * 1024 * 1024,
  }, options || {}));
}

/* ------------------------------------------------------------------ *
 * Test doubles
 * ------------------------------------------------------------------ */

/** A message shaped like the parts of a discord.js message the bot reads. */
function message(content, attachments, extra) {
  return Object.assign({
    id: `m${Math.random().toString(36).slice(2)}`,
    content,
    attachments: attachments || [],
    author: { id: 'user-1', bot: false },
  }, extra || {});
}

/** An attachment shaped like a discord.js attachment. */
function attachment(name, options) {
  const opts = options || {};
  return {
    name,
    size: typeof opts.size === 'number' ? opts.size : 64,
    url: opts.url || `https://cdn.discordapp.com/attachments/1/2/${encodeURIComponent(name)}?ex=abc&is=def&hm=ghi`,
    proxyURL: opts.proxyURL,
  };
}

/** Adapters that record what the bot would have sent and edited. */
function makeAdapters() {
  const sent = [];
  const adapters = {
    send: async (payload) => {
      const entry = { payload, firstPayload: payload, edited: [] };
      sent.push(entry);
      return entry;
    },
    edit: async (handle, payload) => {
      if (!handle) throw new Error('edit without a handle');
      handle.edited.push(payload);
      handle.payload = payload;
      return true;
    },
  };
  return {
    adapters,
    sent,
    last: () => sent[sent.length - 1],
  };
}

/** A handler wired to the real engine, a fake downloader and a temp root. */
function makeHandler(options) {
  const opts = options || {};
  const tmpRoot = opts.tmpRoot || fs.mkdtempSync(path.join(os.tmpdir(), 'studfuscator-test-'));
  const logs = [];
  const uploads = [];
  const uploadScrap = opts.uploadScrap || (async (input) => {
    uploads.push(input);
    return {
      scrapID: 'test123', url: 'https://rubis.app/view/?scrap=test123&key=test-key',
      visibility: 'private', accessKey: 'test-key',
    };
  });
  const handler = core.createHandler({
    tmpRoot,
    clientId: opts.clientId,
    download: opts.download || (async () => Buffer.from('print("from download")', 'latin1')),
    obfuscate: opts.obfuscate,
    uploadScrap,
    limits: Object.assign({ COOLDOWN_MS: 0, PROGRESS_EDIT_MS: 0 }, opts.limits || {}),
    logger: (level, text) => logs.push(`${level}: ${text}`),
  });
  return { handler, tmpRoot, logs, uploads };
}

/** The Lua 5.1 a Luau program must behave like, i.e. the transpiled source. */
function luauReference(source, name) {
  const detection = detect(source, { filename: name || 'input.luau' });
  return new Transpiler({ filename: name || 'input.luau' }).transpile(detection.ast).source;
}

/**
 * Run the engine output for `source` and compare it with `referenceSource`
 * (defaults to `source`, which is only valid for plain Lua 5.1 input).
 */
function runBoth(interpreter, source, code, label, referenceSource) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studfuscator-run-'));
  const inputPath = path.join(dir, 'input.lua');
  const outputPath = path.join(dir, 'obfuscated.lua');
  try {
    fs.writeFileSync(inputPath, referenceSource === undefined ? source : referenceSource, 'latin1');
    fs.writeFileSync(outputPath, code, 'latin1');

    const syntax = run('luac5.1', ['-p', outputPath]);
    if (syntax.error || syntax.status !== 0) {
      return { ok: false, reason: `obfuscated output is not valid Lua (${(syntax.stderr || syntax.error || '').trim()})` };
    }

    const reference = run(interpreter.name, [inputPath]);
    const obfuscated = run(interpreter.name, [outputPath]);
    const same = reference.stdout === obfuscated.stdout
      && reference.stderr === obfuscated.stderr
      && reference.status === obfuscated.status;
    return {
      ok: same,
      reason: same
        ? `${String(obfuscated.stdout).length} bytes of stdout`
        : `${label || 'output'} differs: ${JSON.stringify(String(obfuscated.stdout).slice(0, 120))} vs ${JSON.stringify(String(reference.stdout).slice(0, 120))}`,
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function countDirEntries(dir) {
  try {
    return fs.readdirSync(dir).length;
  } catch (err) {
    return -1;
  }
}

/* ------------------------------------------------------------------ *
 * 1. helpers
 * ------------------------------------------------------------------ */

function checkHelpers() {
  process.stdout.write('helpers\n');

  const commands = [
    ['.l print(1)', 'text', 'print(1)'],
    ['.l', 'empty', ''],
    ['.l   ', 'empty', ''],
    ['.l help', 'none', ''],
    ['.lhelp', 'none', ''],
    ['.L HELP', 'none', ''],
    ['.l ```lua\nprint(1)\n```', 'text', '```lua\nprint(1)\n```'],
    ['.load(x)', 'none', ''],
    ['.lua file', 'none', ''],
    ['print(1)', 'none', ''],
    ['', 'none', ''],
    ['   ', 'none', ''],
  ];
  const bad = commands.filter(([input, kind, body]) => {
    const parsed = core.parseCommand(input);
    return parsed.kind !== kind || (body && parsed.body !== body);
  });
  report('command parsing', bad.length === 0, bad.map(([input]) => JSON.stringify(input)).join(', '));
  report('retired help command is ignored',
    core.parseCommand('.l help').kind === 'none'
    && core.parseCommand('.L HELP').kind === 'none');

  report('code fence stripping',
    core.stripFence('```lua\nprint(1)\n```') === 'print(1)'
    && core.stripFence('```\nprint(2)\n```') === 'print(2)'
    && core.stripFence('print(3)') === 'print(3)'
    && core.stripFence('``````') === '');

  const names = [
    ['script.lua', 'script.lua'],
    ['../../etc/passwd.lua', 'passwd.lua'],
    ['..\\..\\windows\\system32\\evil.lua', 'evil.lua'],
    ['/absolute/path/x.luau', 'x.luau'],
    ['.hidden.luau', 'hidden.luau'],
    ['', 'message.lua'],
    ['weird name!.lua', 'weird_name_.lua'],
    ['nul\u0000byte.lua', 'nulbyte.lua'],
    ['...lua', 'lua'],
  ];
  const badNames = names.filter(([input, expected]) => core.sanitizeFilename(input) !== expected);
  const long = core.sanitizeFilename(`${'a'.repeat(400)}.lua`);
  report('file name sanitising', badNames.length === 0 && long.length <= 100 && long.endsWith('.lua')
    && !core.sanitizeFilename('../../x.lua').includes('/'),
  badNames.map(([input, expected]) => `${input} -> ${core.sanitizeFilename(input)} (want ${expected})`).join('; ') || `${long.length} chars`);

  report('extension handling',
    core.extensionOf('a.LUA') === '.lua'
    && core.extensionOf('no-extension') === ''
    && core.isSupportedFile('x.luau') && core.isSupportedFile('x.txt')
    && !core.isSupportedFile('x.js') && !core.isSupportedFile('x.lua.exe'));

  const urls = [
    ['https://cdn.discordapp.com/attachments/1/2/a.lua', true],
    ['https://media.discordapp.net/attachments/1/2/a.lua', true],
    ['http://cdn.discordapp.com/a.lua', false],
    ['https://cdn.discordapp.com.evil.com/a.lua', false],
    ['https://evil-discordapp.com/a.lua', false],
    ['https://127.0.0.1/a.lua', false],
    ['file:///etc/passwd', false],
    ['not a url', false],
    ['', false],
  ];
  const badUrls = urls.filter(([url, expected]) => core.isAllowedUrl(url) !== expected);
  report('attachment URL allow list', badUrls.length === 0, badUrls.map(([url]) => url).join(', '));

  const oversized = core.validateAttachment(attachment('big.lua', { size: 6 * 1024 * 1024 }));
  const wrongType = core.validateAttachment(attachment('payload.exe', { size: 10 }));
  const offSite = core.validateAttachment(attachment('a.lua', { size: 10, url: 'https://example.com/a.lua' }));
  const fine = core.validateAttachment(attachment('../../a.lua', { size: 10 }));
  report('attachment validation',
    oversized.ok === false && oversized.reason.includes('5 MB')
    && wrongType.ok === false && wrongType.reason.includes('.lua, .luau, .txt')
    && offSite.ok === false && offSite.reason.toLowerCase().includes('refused')
    && fine.ok === true && fine.name === 'a.lua'
    && Array.isArray(fine.urls) && fine.urls.length === 1 && fine.urls[0] === fine.url,
    [oversized.reason, wrongType.reason, offSite.reason, fine.name].join(' | '));

  // discord.js `message.attachments` is a Collection (a Map): iterating it
  // directly yields [id, attachment] pairs, so the picker must read values().
  const fromCollection = core.pickAttachment(new Map([['1', attachment('a.lua')]]));
  report('Map-like attachment collections are read by value',
    Boolean(fromCollection) && fromCollection.valid.ok === true
    && fromCollection.valid.name === 'a.lua',
    fromCollection ? (fromCollection.valid.reason || fromCollection.valid.name) : 'nothing picked');

  report('text validation',
    core.validateTextSource('print(1)').ok
    && !core.validateTextSource('').ok
    && !core.validateTextSource('   ').ok
    && core.validateTextSource('print(1)\u0000').ok === false
    && core.validateTextSource('x'.repeat(core.LIMITS.MAX_TEXT_BYTES + 1)).ok === false
    && core.validateTextSource('x'.repeat(core.LIMITS.MAX_TEXT_BYTES)).ok === true);

  const cooldown = new core.Cooldown(1000);
  const first = cooldown.check('u', 1000);
  const second = cooldown.check('u', 1400);
  const other = cooldown.check('v', 1400);
  const third = cooldown.check('u', 2000);
  cooldown.reset('u');
  const afterReset = cooldown.check('u', 2000);
  report('per-user cooldown',
    first.allowed && !second.allowed && second.retryAfterMs === 600
    && other.allowed && third.allowed && afterReset.allowed,
    `${first.allowed}/${second.allowed}/${second.retryAfterMs}/${other.allowed}/${third.allowed}`);

  const secret = 'MTIzNDU2Nzg5MDEyMzQ1Njc4.GhIjKl.MNOPQRSTUVWXYZabcdef123456789';
  const redacted = core.redact(`token ${secret} url https://cdn.discordapp.com/attachments/1/2/a.lua?ex=abc&is=def and DISCORD_TOKEN=${secret}`);
  report('secret redaction',
    !redacted.includes(secret) && !redacted.includes('?ex=abc') && redacted.includes('[redacted token]') && redacted.includes('DISCORD_TOKEN=[redacted]'),
    redacted);

  report('human byte sizes',
    core.humanBytes(512) === '512 B' && core.humanBytes(1024) === '1 KB' && core.humanBytes(102400) === '100 KB'
    && core.humanBytes(5 * 1024 * 1024) === '5 MB' && core.humanBytes(1572864) === '1.5 MB',
    [512, 1024, 102400, 5242880, 1572864].map(core.humanBytes).join(', '));

  let traversal = false;
  try {
    core.assertInside('/tmp/studfuscator-job', '/tmp/studfuscator-job/../../etc/passwd');
  } catch (err) {
    traversal = err.code === 'ERR_PATH_TRAVERSAL';
  }
  const contained = core.assertInside('/tmp/studfuscator-job', '/tmp/studfuscator-job/obfuscated.lua');
  report('path containment', traversal && contained.endsWith('obfuscated.lua'));

}

/* ------------------------------------------------------------------ *
 * 2. download guard rails
 * ------------------------------------------------------------------ */

function checkDownload() {
  process.stdout.write('attachment download\n');

  const cdn = 'https://cdn.discordapp.com/attachments/1/2/a.lua?ex=abc';
  const headers = (map) => ({ get: (key) => (map || {})[key.toLowerCase()] || null });

  const streaming = async () => ({
    ok: true,
    status: 200,
    headers: headers({ 'content-length': '11' }),
    body: (async function* () {
      yield Buffer.from('print(1)');
      yield Buffer.from('\n');
    })(),
  });

  const asBuffer = async () => ({
    ok: true,
    status: 200,
    headers: headers(),
    body: null,
    arrayBuffer: async () => Buffer.from('print(2)\n', 'latin1'),
  });

  return (async () => {
    const guard = async (fn) => {
      try {
        return { value: await fn() };
      } catch (err) {
        return { error: err };
      }
    };

    const okStream = await guard(() => core.downloadAttachment(cdn, { fetchImpl: streaming }));
    report('streamed download', okStream.value && okStream.value.toString('latin1') === 'print(1)\n',
      okStream.error ? okStream.error.message : `${okStream.value && okStream.value.length} bytes`);

    const okBuffer = await guard(() => core.downloadAttachment(cdn, { fetchImpl: asBuffer }));
    report('buffer download fallback', okBuffer.value && okBuffer.value.toString('latin1') === 'print(2)\n');

    const asserted = [];
    const capture = async (url, options) => {
      asserted.push(options);
      return streaming();
    };
    await guard(() => core.downloadAttachment(cdn, { fetchImpl: capture, maxBytes: 1024 }));
    report('download request hardening',
      asserted.length === 1 && asserted[0].redirect === 'follow' && !!asserted[0].signal,
      asserted.length ? `redirect=${asserted[0].redirect} signal=${!!asserted[0].signal}` : 'fetch not called');

    const authenticated = [];
    await guard(() => core.downloadAttachment(cdn, {
      token: 'test.token.value',
      fetchImpl: async (url, options) => { authenticated.push(options); return streaming(); },
    }));
    report('download identifies as DiscordBot and sends the bot token',
      authenticated.length === 1
      && /^DiscordBot \(/.test(authenticated[0].headers['user-agent'])
      && authenticated[0].headers.authorization === 'Bot test.token.value',
      authenticated.length
        ? `ua=${authenticated[0].headers['user-agent']} auth=${Boolean(authenticated[0].headers.authorization)}`
        : 'fetch not called');

    const proxyCdn = 'https://media.discordapp.net/attachments/1/2/a.lua?ex=abc';
    const fallback = await guard(() => core.downloadAttachment([cdn, proxyCdn], {
      fetchImpl: async (url) => (url === cdn
        ? { ok: false, status: 404, headers: headers() }
        : streaming()),
    }));
    report('download falls back to the proxy URL',
      fallback.value && fallback.value.toString('latin1') === 'print(1)\n',
      fallback.error ? fallback.error.message : `${fallback.value && fallback.value.length} bytes`);

    const offSite = await guard(() => core.downloadAttachment('http://localhost/a.lua', { fetchImpl: async () => { throw new Error('fetch must not run'); } }));
    report('non-Discord URL refused', offSite.error && offSite.error.code === 'ERR_BAD_URL', offSite.error && offSite.error.message);

    const declared = await guard(() => core.downloadAttachment(cdn, {
      fetchImpl: async () => ({ ok: true, status: 200, headers: headers({ 'content-length': '900000' }), body: (async function* () { yield Buffer.from('x'); })() }),
      maxBytes: 1024,
    }));
    report('declared size rejected before reading', declared.error && declared.error.code === 'ERR_TOO_LARGE', declared.error && declared.error.message);

    const streamed = await guard(() => core.downloadAttachment(cdn, {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: headers(),
        body: (async function* () {
          for (let i = 0; i < 10; i += 1) yield Buffer.alloc(64, 0x41);
        })(),
      }),
      maxBytes: 100,
    }));
    report('streamed size rejected mid-flight', streamed.error && streamed.error.code === 'ERR_TOO_LARGE', streamed.error && streamed.error.message);

    const http = await guard(() => core.downloadAttachment(cdn, {
      fetchImpl: async () => ({ ok: false, status: 403, headers: headers() }),
    }));
    report('HTTP failure reported', http.error && http.error.code === 'ERR_DOWNLOAD' && http.error.message.includes('403'), http.error && http.error.message);

    const empty = await guard(() => core.downloadAttachment(cdn, {
      fetchImpl: async () => ({ ok: true, status: 200, headers: headers({ 'content-length': '0' }), body: (async function* () {})() }),
    }));
    report('empty download rejected', empty.error && empty.error.code === 'ERR_EMPTY_SOURCE', empty.error && empty.error.message);

    const timeout = await guard(() => core.downloadAttachment(cdn, {
      timeoutMs: 60,
      // A fetch that never answers: the aborted signal must surface as a
      // timeout, and the keep-alive handle keeps the test process alive.
      fetchImpl: (url, options) => new Promise((resolve, reject) => {
        const keepAlive = setTimeout(() => reject(new Error('never resolves')), 30000);
        options.signal.addEventListener('abort', () => {
          clearTimeout(keepAlive);
          const err = new Error('the operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      }),
    }));
    report('download timeout', timeout.error && timeout.error.code === 'ERR_DOWNLOAD_TIMEOUT', timeout.error && timeout.error.message);

    report('stale job sweep removes only old directories', await (async () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studfuscator-sweep-'));
      try {
        fs.mkdirSync(path.join(root, 'studfuscator-old'));
        fs.mkdirSync(path.join(root, 'studfuscator-new'));
        fs.mkdirSync(path.join(root, 'unrelated'));
        const past = new Date(Date.now() - 2 * 60 * 60 * 1000);
        fs.utimesSync(path.join(root, 'studfuscator-old'), past, past);
        const removed = await core.cleanStaleTempDirs(root, 60 * 60 * 1000);
        const left = fs.readdirSync(root).sort().join(',');
        return removed === 1 && left === 'studfuscator-new,unrelated';
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    })());
  })();
}

/* ------------------------------------------------------------------ *
 * 3. `.l <code>`
 * ------------------------------------------------------------------ */

async function checkTextRequests(interpreter) {
  process.stdout.write('direct text requests\n');

  const { handler, tmpRoot, uploads } = makeHandler();
  try {
    const io = makeAdapters();
    const source = 'print("Hello World")';
    const report1 = await handler.handleMessage(message(`.l ${source}`), io.adapters);

    const embed = report1.embed || {};
    const description = embed.description || '';
    const steps = report1.steps || [];

    report('.l <code> succeeds',
      report1.ok === true
      && report1.kind === 'text'
      && report1.language === 'Universal (Lua/Luau)'
      && report1.code.length > 0
      && report1.bytes > 0
      && report1.attachment && report1.attachment.name === 'obfuscated.lua'
      && report1.attachment.data.length === report1.bytes,
      `ok=${report1.ok} lang=${report1.language} bytes=${report1.bytes} reason=${report1.reason || '-'}`);

    report('Rubiš receives the exact generated output privately',
      uploads.length === 1 && uploads[0].content === report1.code
      && uploads[0].visibility === 'private' && uploads[0].title.includes('obfuscated.lua'),
      `uploads=${uploads.length} visibility=${uploads[0] && uploads[0].visibility}`);

    report('result is a watermark line then one line of Lua',
      report1.code.split('\n').length === 3 && report1.code.endsWith('\n')
      && report1.code.startsWith(`-- ${WATERMARK}\n`),
      `${report1.code.length} bytes, ${report1.code.split('\n').length - 1} line(s)`);

    report('engine steps are reported in order',
      steps[0] === 'Source received'
      && steps[steps.length - 1] === 'Applying integrity checks'
      && steps.includes('Detecting source language...')
      && steps.includes('Detected: Universal (Lua/Luau)')
      && steps.includes('Compiling custom bytecode')
      && steps.indexOf('Minifying source') < steps.indexOf('Compiling custom bytecode')
      && steps.indexOf('Compiling custom bytecode') < steps.indexOf('Generating protected VM'),
      steps.slice(0, 3).join(' > '));

    report('processing embed first, success embed last',
      io.sent.length === 1
      && (io.sent[0].edited.length >= 1)
      && io.sent[0].edited[0].attachment && io.sent[0].edited[0].attachment.name === 'obfuscated.lua'
      && io.sent[0].firstPayload.embeds[0].description === 'Status: Processing\nFile: message.lua\n\nPlease wait...'
      && io.sent[0].edited[0].embeds[0].description === 'Status: Success\nLanguage: Universal (Lua/Luau)\nFile: obfuscated.lua\n\nRubiš:\nhttps://rubis.app/view/?scrap=test123&key=test-key',
      `${io.sent.length} reply, ${io.sent[0].edited.length} edit(s)`);

    report('success embed content',
      embed.title === 'Studfuscator'
      && description.includes('Status: Success')
      && description.includes('Language: Universal (Lua/Luau)')
      && description.includes('File: obfuscated.lua')
      && description.includes('Rubiš:')
      && description.includes('https://rubis.app/view/?scrap=test123&key=test-key')
      && !/instructions|constants|vm shards|opcode|bytecode|compiler|encryption/i.test(description)
      && !embed.fields,
      description);

    report('all processing happened in the job directory', countDirEntries(tmpRoot) === 0 && report1.cleanedUp === true,
      `${countDirEntries(tmpRoot)} leftover entr(ies)`);

    const failedUpload = makeHandler({ uploadScrap: async () => { throw core.coreError('ERR_RUBIS_TOO_LARGE', 'Rubiš output is over the service limit.'); } });
    const failedIO = makeAdapters();
    const localSuccess = await failedUpload.handler.handleMessage(message('.l print("still local")'), failedIO.adapters);
    report('Rubiš failure is shown while local output remains successful',
      localSuccess.ok && localSuccess.attachment && localSuccess.rubisError
      && localSuccess.embed.description === 'Status: Failed\nReason: Rubiš could not accept the output size. The obfuscated file is attached.'
      && failedIO.last().payload.attachment.name === 'obfuscated.lua',
      localSuccess.rubisError || 'no upload failure reported');
    fs.rmSync(failedUpload.tmpRoot, { recursive: true, force: true });

    const ignoredHelp = makeHandler();
    const helpIO = makeAdapters();
    const helpReport = await ignoredHelp.handler.handleMessage(message('.l help'), helpIO.adapters);
    report('.l help sends no Discord response', helpReport.ignored && helpIO.sent.length === 0);
    fs.rmSync(ignoredHelp.tmpRoot, { recursive: true, force: true });

    if (interpreter) {
      const outcome = runBoth(interpreter, source, report1.code, '.l <code>');
      report('obfuscated output runs and matches the reference', outcome.ok, outcome.reason);
    }

    // Luau typed text inside a Markdown fence, exactly as Discord sends it.
    const luauSource = 'local x: number = 2\nprint(`value {x * 3}`)';
    const io2 = makeAdapters();
    const report2 = await handler.handleMessage(message(`.l \`\`\`lua\n${luauSource}\n\`\`\``), io2.adapters);
    report('.l ```luau``` text is detected and transpiled',
      report2.ok === true && report2.language === 'Luau'
      && (report2.steps || []).some((line) => line.includes('Transpiling Luau to Lua 5.1'))
      && report2.embed.description.includes('Language: Luau'),
      `ok=${report2.ok} lang=${report2.language}`);

    if (interpreter && report2.ok) {
      const outcome = runBoth(interpreter, luauSource, report2.code, '.l luau', luauReference(luauSource, 'message.luau'));
      report('transpiled Luau output runs and matches the reference', outcome.ok, outcome.reason);
    }

    // The CLI and the bot must print the exact same label for the same text.
    const parityCases = [
      ['Universal (Lua/Luau)', 'local function add(a, b) return a + b end\nprint(add(1, 2))'],
      ['Lua 5.1', 'local f = io.open("x")\nprint(f)'],
      ['Luau', 'local x: number = 1\nprint(x)'],
      ['Luau', 'local Players = game:GetService("Players")\nprint(Players)'],
    ];
    for (const [label, paritySource] of parityCases) {
      const cliLog = [];
      const cliBuild = obfuscate(paritySource, { name: 'parity.lua', seed: 99, log: (line) => cliLog.push(line) });
      const parityIO = makeAdapters();
      const parityReport = await handler.handleMessage(message(`.l ${paritySource}`), parityIO.adapters);
      report(`cli and bot agree on the language label: ${label}`,
        parityReport.ok === true
        && parityReport.language === label
        && cliBuild.stats.language === label
        && cliLog.includes(`Detected: ${label}`),
        `bot=${parityReport.language} cli=${cliBuild.stats.language}`);
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------ *
 * 4. `.l` + attachment
 * ------------------------------------------------------------------ */

async function checkFileRequests(interpreter) {
  process.stdout.write('file requests\n');

  const casePath = path.join(CASES, '01_basics.lua');
  const caseSource = fs.readFileSync(casePath, 'latin1');
  const luauSource = 'local total: number = 0\nfor i = 1, 3 do total += i end\nprint(total, `sum={total}`)';

  let downloadCalls = 0;
  let dirsDuringDownload = [];
  const { handler, tmpRoot } = makeHandler({
    download: async (urls) => {
      downloadCalls += 1;
      dirsDuringDownload = fs.readdirSync(tmpRoot);
      const url = Array.isArray(urls) ? urls[0] : urls;
      return Buffer.from(url.includes('luau') ? luauSource : caseSource, 'latin1');
    },
  });

  try {
    const io = makeAdapters();
    const report1 = await handler.handleMessage(message('.l', [attachment('01_basics.lua')]), io.adapters);
    report('.l + attachment succeeds',
      report1.ok === true
      && downloadCalls === 1
      && (report1.steps || [])[0] === 'File received: 01_basics.lua'
      && report1.language === 'Universal (Lua/Luau)'
      && report1.embed.description.includes('File: obfuscated.lua'),
      `ok=${report1.ok} lang=${report1.language} reason=${report1.reason || '-'}`);

    const ioCollection = makeAdapters();
    const fromCollection = await handler.handleMessage(
      message('.l', new Map([['1', attachment('01_basics.lua')]])),
      ioCollection.adapters,
    );
    report('.l + attachment from a discord.js Collection succeeds',
      fromCollection.ok === true && (fromCollection.steps || [])[0] === 'File received: 01_basics.lua',
      `ok=${fromCollection.ok} reason=${fromCollection.reason || '-'}`);

    report('per-request temp directory is used while working',
      dirsDuringDownload.length === 1 && dirsDuringDownload[0].startsWith('studfuscator-')
      && countDirEntries(tmpRoot) === 0,
      `during=${dirsDuringDownload.join(',')} after=${countDirEntries(tmpRoot)}`);

    if (interpreter) {
      const outcome = runBoth(interpreter, caseSource, report1.code, '01_basics.lua');
      report('uploaded file obfuscates to matching output', outcome.ok, outcome.reason);
    }

    const io2 = makeAdapters();
    const report2 = await handler.handleMessage(message('.l', [attachment('script.luau')]), io2.adapters);
    report('.l + .luau attachment is transpiled',
      report2.ok === true && report2.language === 'Luau'
      && (report2.steps || []).includes('Transpiling Luau to Lua 5.1'),
      `ok=${report2.ok} lang=${report2.language} reason=${report2.reason || '-'}`);

    if (interpreter && report2.ok) {
      const outcome = runBoth(interpreter, luauSource, report2.code, 'script.luau', luauReference(luauSource, 'script.luau'));
      report('uploaded Luau obfuscates to matching output', outcome.ok, outcome.reason);
    }

    // A hostile file name must never escape the job directory.
    const io3 = makeAdapters();
    const report3 = await handler.handleMessage(message('.l', [attachment('../../../etc/cron.d/pwn.lua')]), io3.adapters);
    report('hostile attachment name is contained',
      report3.ok === true
      && (report3.steps || [])[0] === 'File received: pwn.lua'
      && countDirEntries(tmpRoot) === 0,
      `${(report3.steps || [])[0]} leftovers=${countDirEntries(tmpRoot)}`);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------ *
 * 5. rejections
 * ------------------------------------------------------------------ */

async function checkRejections() {
  process.stdout.write('rejections\n');

  // One handler whose downloader serves each failure case its own payload.
  const downloads = async (urls) => {
    const url = Array.isArray(urls) ? urls[0] : urls;
    if (url.includes('broken')) throw core.coreError('ERR_DOWNLOAD', 'the attachment could not be downloaded (HTTP 500)');
    if (url.includes('empty')) return Buffer.alloc(0);
    if (url.includes('bad')) return Buffer.from('print(', 'latin1');
    return Buffer.from('print("ok")', 'latin1');
  };
  const { handler, tmpRoot, logs } = makeHandler({
    download: downloads,
    clientId: 'self-bot',
    limits: { MAX_TEXT_BYTES: 2048 },
  });

  const cases = [
    ['no input', message('.l', []), /No source was provided/],
    ['bot message ignored', message('.l print(1)', [], { author: { id: 'other', bot: true } }), null],
    ['own message ignored', message('.l print(1)', [], { author: { id: 'self-bot', bot: false } }), null],
    ['non-command ignored', message('hello there', []), null],
    ['lookalike command ignored', message('.load(5)', []), null],
    ['oversize text', message(`.l ${'print(1)\n'.repeat(400)}`, []), /Upload it as a file instead/],
    ['binary text', message('.l print(1)\u0000', []), /binary data/],
    ['unsupported extension', message('.l', [attachment('payload.exe')]), /is not a supported file type/],
    ['oversize upload', message('.l', [attachment('huge.lua', { size: 6 * 1024 * 1024 })]), /5 MB/],
    ['off-site url', message('.l', [attachment('a.lua', { url: 'https://example.com/a.lua' })]), /Refused to download/],
    ['download failure', message('.l', [attachment('broken.lua')]), /HTTP 500/],
    ['empty response', message('.l', [attachment('empty.lua')]), /empty/],
    ['syntax error', message('.l print(', []), /unexpected symbol/],
    ['syntax error in upload', message('.l', [attachment('bad.lua')]), /unexpected symbol/],
  ];

  try {
    for (const [label, msg, pattern, status] of cases) {
      const io = makeAdapters();
      const result = await handler.handleMessage(msg, io.adapters);

      if (pattern === null) {
        report(label, result.ignored === true && result.ok === true && io.sent.length === 0);
        continue;
      }

      const reason = result.reason || '';
      const embed = result.embed || {};
      const description = embed.description || '';
      report(label,
        result.ok === false
        && pattern.test(reason)
        && description.includes('Status: Failed')
        && !/instructions|constants|vm shards|opcode|bytecode|compiler|encryption/i.test(description)
        && description.includes('Reason:')
        && io.sent.length === 1
        && io.sent[0].payload.embeds.length === 1
        && io.sent[0].payload.embeds[0].color === core.COLORS.error,
        `reason=${JSON.stringify(reason)}`);
    }

    // Nothing above should have left a temporary directory behind.
    report('no temp files survive a rejected request',
      countDirEntries(tmpRoot) === 0,
      `${countDirEntries(tmpRoot)} leftover entr(ies)`);

    // Successful runs must not log the source or anything else sensitive.
    const io = makeAdapters();
    await handler.handleMessage(message('.l print("logged")'), io.adapters);
    report('job log line carries no source',
      logs.some((line) => line.includes('obfuscated')) && !logs.join('\n').includes('print("logged")'),
      logs[logs.length - 1]);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------ *
 * 6. isolation and concurrency
 * ------------------------------------------------------------------ */

async function checkIsolation() {
  process.stdout.write('isolation and concurrency\n');

  const seen = [];
  const { handler, tmpRoot } = makeHandler({
    download: async (urls) => {
      const url = Array.isArray(urls) ? urls[0] : urls;
      seen.push({ url, listing: fs.readdirSync(tmpRoot).slice().sort() });
      return Buffer.from(`print("${url.includes('two') ? 'two' : 'one'}")`, 'latin1');
    },
  });

  try {
    const ioA = makeAdapters();
    const ioB = makeAdapters();
    const [a, b] = await Promise.all([
      handler.handleMessage(message('.l', [attachment('one.lua')], { author: { id: 'user-a', bot: false } }), ioA.adapters),
      handler.handleMessage(message('.l', [attachment('two.lua')], { author: { id: 'user-b', bot: false } }), ioB.adapters),
    ]);

    const first = seen.find((entry) => entry.url.includes('one'));
    const second = seen.find((entry) => entry.url.includes('two'));
    const ownDir = (result) => path.basename(result.tempDir || '');
    report('two users are served concurrently',
      a.ok === true && b.ok === true && a.bytes > 0 && b.bytes > 0
      && a.tempDir !== b.tempDir
      && !!first && !!second
      && first.listing.includes(ownDir(a))
      && second.listing.includes(ownDir(b)),
      `dirs ${ownDir(a)},${ownDir(b)}; saw ${first ? first.listing.join('+') : '-'} | ${second ? second.listing.join('+') : '-'}`);

    report('concurrent jobs clean up independently',
      countDirEntries(tmpRoot) === 0 && a.cleanedUp === true && b.cleanedUp === true,
      `${countDirEntries(tmpRoot)} leftover entr(ies)`);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------ *
 * 7. cooldown through the handler
 * ------------------------------------------------------------------ */

async function checkCooldown() {
  process.stdout.write('cooldown\n');

  const { handler, tmpRoot } = makeHandler({ limits: { COOLDOWN_MS: 60000 } });
  try {
    const io1 = makeAdapters();
    const first = await handler.handleMessage(message('.l print(1)'), io1.adapters);

    const io2 = makeAdapters();
    const second = await handler.handleMessage(message('.l print(2)'), io2.adapters);

    const io3 = makeAdapters();
    const other = await handler.handleMessage(message('.l print(3)', [], { author: { id: 'user-2', bot: false } }), io3.adapters);

    report('second request in the window is rate limited',
      first.ok === true
      && second.ok === false
      && /Rate limited/.test(second.reason)
      && second.embed.description === 'Status: Failed\nReason: Please wait before sending another request.',
      `reason=${JSON.stringify(second.reason)}`);

    report('cooldown is per user and resettable',
      other.ok === true && (() => {
        handler.cooldown.reset('user-1');
        return true;
      })() === true);

    const io4 = makeAdapters();
    const again = await handler.handleMessage(message('.l print(4)'), io4.adapters);
    report('reset lets the user retry immediately', again.ok === true, again.reason || 'ok');
    report('rate limited requests leave no temp files', countDirEntries(tmpRoot) === 0);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------ *
 * 8. discord.js layer
 * ------------------------------------------------------------------ */

async function checkTransport(interpreter) {
  process.stdout.write('discord.js transport\n');

  if (!bot.discord) {
    report('discord.js is installed', false, bot.discordLoadError && bot.discordLoadError.message);
    return;
  }
  report('discord.js is installed', true, bot.discord.version);

  const secret = 'MTIzNDU2Nzg5MDEyMzQ1Njc4.GhIjKl.MNOPQRSTUVWXYZabcdef123456789';
  report('token shape check', bot.looksLikeToken(secret) === true && bot.looksLikeToken('not-a-token') === false);

  const client = bot.createClient();
  const gatewayIntents = client.options.intents;
  report('client asks for the message content intent',
    gatewayIntents.has(bot.discord.GatewayIntentBits.MessageContent)
    && gatewayIntents.has(bot.discord.GatewayIntentBits.DirectMessages)
    && gatewayIntents.has(bot.discord.GatewayIntentBits.GuildMessages));
  await client.destroy().catch(() => {});

  // Adapters: reply first, then edit in place with the generated file.
  const replies = [];
  const fakeMessage = {
    author: { id: 'user-1', bot: false },
    reply: async (options) => {
      const handle = { options, edits: [], edit: async (next) => { handle.edits.push(next); } };
      replies.push(handle);
      return handle;
    },
  };
  const adapters = bot.createAdapters(fakeMessage);
  const handle = await adapters.send(core.payload(core.processingEmbed({ language: 'Lua 5.1', input: 'direct message' })));
  await adapters.edit(handle, core.payload(core.successEmbed({ language: 'Lua 5.1' }), { name: 'obfuscated.lua', data: Buffer.from('print(1)') }));
  report('adapters reply then edit with the generated file',
    replies.length === 1
    && replies[0].options.embeds.length === 1
    && replies[0].edits.length === 1
    && replies[0].edits[0].files && replies[0].edits[0].files[0].name === 'obfuscated.lua'
    && replies[0].options.allowedMentions && replies[0].options.allowedMentions.repliedUser === false,
    `${replies.length} reply, ${replies[0] ? replies[0].edits.length : 0} edit(s)`);

  // Full startup with a stub gateway: the token must never be logged.
  const logged = [];
  const sent = [];
  const fakeClient = new (class extends require('events').EventEmitter {
    constructor() {
      super();
      this.user = { id: 'bot-1', tag: 'studfuscator#0001' };
      this.options = { intents: new Set() };
    }
    isReady() { return false; }
    async login() { setTimeout(() => this.emit('ready'), 5); }
    async destroy() { this.destroyed = true; }
  })();

  const started = await bot.start({
    token: secret,
    client: fakeClient,
    tmpRoot: os.tmpdir(),
    limits: { COOLDOWN_MS: 0, PROGRESS_EDIT_MS: 0 },
    logger: (level, text) => logged.push(`${level}: ${text}`),
  });

  report('start() logs in without leaking the token',
    started !== null
    && logged.some((line) => line.includes('logged in as'))
    && !logged.join('\n').includes(secret),
    logged.join(' | ').slice(0, 160));

  if (started) {
    const messageForBot = (content) => Object.assign({
      author: { id: 'user-9', bot: false },
      reply: async (options) => {
        const entry = { options, edit: async (next) => { entry.options = next; } };
        sent.push(entry);
        return entry;
      },
    }, { content, attachments: [] });

    await bot.onMessage(fakeClient, () => started.handler(), messageForBot('.l print("via transport")'), () => {});
    const produced = sent[0] && sent[0].options;
    report('messageCreate path produces an obfuscated file',
      !!produced && produced.files && produced.files[0].name === 'obfuscated.lua',
      produced && produced.files ? produced.files[0].name : 'no file');
    if (interpreter && produced && produced.files) {
      const code = produced.files[0].attachment;
      const outcome = runBoth(interpreter, 'print("via transport")', Buffer.isBuffer(code) ? code.toString('latin1') : String(code), 'transport');
      report('transport output runs and matches', outcome.ok, outcome.reason);
    }

    await started.shutdown('test');
    report('shutdown destroys the client', fakeClient.destroyed === true);
  }

  // Missing token: a clear hint, a non-zero exit code, no crash.
  const noToken = [];
  const before = process.exitCode;
  const empty = await bot.start({ token: '', client: fakeClient, logger: (level, text) => noToken.push(`${level}: ${text}`) });
  const sawExitCode = process.exitCode === 1;
  process.exitCode = before;
  report('missing token reports a hint and fails cleanly',
    empty === null && sawExitCode && noToken.join('\n').includes('DISCORD_TOKEN is not set'),
    noToken.join(' | ').slice(0, 160));
}

/* ------------------------------------------------------------------ *
 * 9. src/api.js
 * ------------------------------------------------------------------ */

async function checkApi(interpreter) {
  process.stdout.write('programmatic API\n');

  report('limits are exported',
    api.MAX_SOURCE_BYTES === 5 * 1024 * 1024 && api.MAX_TEXT_BYTES === 100 * 1024
    && core.LIMITS.MAX_FILE_BYTES === api.MAX_SOURCE_BYTES);

  report('dialect detection is exposed without building',
    api.detectSource('local x: number = 1').language === 'Luau'
    && api.detectSource('print(1)').language === 'Universal (Lua/Luau)'
    && api.detectSource('local f = io.open("x")').language === 'Lua 5.1');

  const source = 'local t = { 1, 2, 3 }\nlocal sum = 0\nfor _, v in ipairs(t) do sum = sum + v end\nprint(sum)';
  const inline = await api.obfuscate(source, { name: 'api.lua', seed: 1234 });
  const worker = await api.obfuscateInWorker(source, { name: 'api.lua', seed: 1234 });
  report('worker and in-process builds agree',
    inline.code.length > 0
    && inline.code === worker.code
    && inline.language === 'Universal (Lua/Luau)'
    && Array.isArray(inline.steps) && inline.steps.length > 0
    && typeof inline.stats === 'object',
    `${inline.bytes} bytes, ${inline.steps.length} steps`);

  if (interpreter) {
    const outcome = runBoth(interpreter, source, inline.code, 'api');
    report('api output runs and matches the reference', outcome.ok, outcome.reason);
  }

  const errors = [];
  const expect = async (label, fn, code) => {
    try {
      await fn();
      errors.push(`${label}: resolved instead of rejecting`);
    } catch (err) {
      if (err.code !== code) errors.push(`${label}: ${err.code} (want ${code})`);
    }
  };
  await expect('empty', () => api.obfuscate(''), 'ERR_EMPTY_SOURCE');
  await expect('typed', () => api.obfuscate(42), 'ERR_INVALID_SOURCE');
  await expect('oversize', () => api.obfuscate('x'.repeat(4096), { maxBytes: 1024 }), 'ERR_SOURCE_TOO_LARGE');
  report('api rejects bad input with stable codes', errors.length === 0, errors.join('; '));

  const pool = new api.Obfuscator({ concurrency: 1, maxQueue: 1, timeoutMs: 60000 });
  const first = pool.run(source, { name: 'q1.lua' });
  const second = pool.run(source, { name: 'q2.lua' });
  let queueError = null;
  try {
    await pool.run(source, { name: 'q3.lua' });
  } catch (err) {
    queueError = err;
  }
  const [one, two] = await Promise.all([first, second]);
  report('worker pool bounds the queue',
    queueError !== null && queueError.code === 'ERR_QUEUE_FULL'
    && one.code.length > 0 && two.code.length > 0
    && pool.pending === 0 && pool.active === 0,
    `queue=${queueError ? queueError.code : 'accepted'} pending=${pool.pending} active=${pool.active}`);

  const buffer = Buffer.from('print("buffer")', 'latin1');
  const fromBuffer = await api.obfuscate(buffer, { name: 'buffer.lua', seed: 5 });
  report('buffer input works like the CLI file read', fromBuffer.code.length > 0 && fromBuffer.language === 'Universal (Lua/Luau)');

  // `npm start` -> studfuscator.js -> cli.js must be one and the same CLI.
  // Both write `<root>/obfuscated.lua`, so keep whatever was there before.
  const cliOutput = path.join(ROOT, 'obfuscated.lua');
  const previousOutput = fs.existsSync(cliOutput) ? fs.readFileSync(cliOutput, 'latin1') : null;

  const cliCase = path.join('test', 'cases', '01_basics.lua');
  const viaAlias = run(process.execPath, ['studfuscator.js', cliCase], { cwd: ROOT });
  const viaCli = run(process.execPath, ['cli.js', cliCase], { cwd: ROOT });
  const normalize = (text) => String(text || '').replace(/\r/g, '');
  report('studfuscator.js alias behaves exactly like cli.js',
    viaAlias.status === 0 && viaCli.status === 0
    && normalize(viaAlias.stdout) === normalize(viaCli.stdout)
    && viaAlias.stdout.includes('[SUCCESS] Output:'),
    `alias=${viaAlias.status} cli=${viaCli.status}`);

  if (interpreter && fs.existsSync(cliOutput)) {
    const reference = run(interpreter.name, [path.join(ROOT, 'test', 'cases', '01_basics.lua')]);
    const obfuscated = run(interpreter.name, [cliOutput]);
    report('CLI alias output runs like the input',
      `${reference.stdout}${reference.stderr}` === `${obfuscated.stdout}${obfuscated.stderr}`,
      `${String(obfuscated.stdout).length} bytes of stdout`);
  }

  // Restore the pre-existing artifact instead of deleting a tracked file.
  if (previousOutput === null) fs.rmSync(cliOutput, { force: true });
  else fs.writeFileSync(cliOutput, previousOutput, 'latin1');
}

/* ------------------------------------------------------------------ *
 * main
 * ------------------------------------------------------------------ */

async function main() {
  const interpreter = findInterpreter();
  process.stdout.write(`bot workflow (node ${process.version}${interpreter ? `, ${interpreter.version}` : ', no Lua interpreter'})\n`);

  checkHelpers();
  await checkDownload();
  await checkTextRequests(interpreter);
  await checkFileRequests(interpreter);
  await checkRejections();
  await checkIsolation();
  await checkCooldown();
  await checkTransport(interpreter);
  await checkApi(interpreter);

  if (failures.length === 0) {
    process.stdout.write('bot: all checks passed\n');
    return 0;
  }
  process.stdout.write(`bot: ${failures.length} check(s) failed\n`);
  return 1;
}

if (require.main === module) {
  main().then((code) => process.exit(code)).catch((err) => {
    process.stdout.write(`  [FAIL] unhandled error: ${err && err.stack ? err.stack : err}\n`);
    process.exit(1);
  });
}

module.exports = { main };
