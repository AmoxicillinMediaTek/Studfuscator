#!/usr/bin/env node
'use strict';

/**
 * Studfuscator - Discord bot.
 *
 *   node bot.js
 *
 * A message-driven front end for the Studfuscator engine.  Everything that can
 * be decided without a Discord connection lives in `src/bot-core.js`; this file
 * only translates between discord.js objects and that core:
 *
 *   .l print("Hello World")   obfuscate code typed in the message
 *   .l                        obfuscate an attached .lua / .luau / .txt file
 *
 * Every request runs the real engine - the same detector, transpiler, minifier,
 * bytecode compiler and protection passes as `node cli.js` - inside a worker
 * thread, so the gateway heartbeat and other users are never blocked.  User
 * source is never executed: it is parsed, compiled and returned as
 * `obfuscated.lua`.
 *
 * The token comes from `.env` (`DISCORD_TOKEN=...`) and is never logged.
 */

try {
  require('dotenv').config({ quiet: true });
} catch (err) {
  /* dotenv is optional: the token can also come from the real environment. */
}

const core = require('./src/bot-core');
const api = require('./src/api');

let discord = null;
let discordLoadError = null;
try {
  discord = require('discord.js');
} catch (err) {
  discordLoadError = err;
}

const BOT_LOG_PREFIX = { info: '[+]', warn: '[!]', error: '[!]' };

/** `[+] message` / `[!] message`, with every secret stripped. */
function defaultLogger(level, message) {
  const prefix = BOT_LOG_PREFIX[level] || '[+]';
  const stream = level === 'error' ? process.stderr : process.stdout;
  stream.write(`${prefix} ${core.redact(message)}\n`);
}

/** A token is `<id>.<timestamp>.<hmac>`; checked without printing anything. */
function looksLikeToken(token) {
  return typeof token === 'string' && /^[\w-]{20,}\.[\w-]{5,}\.[\w-]{20,}$/.test(token.trim());
}

/** Discord intents: guild text plus direct messages, with content access. */
function intents() {
  const { GatewayIntentBits } = discord;
  return [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
  ];
}

/** Create (but do not log in) the discord.js client. */
function createClient(options) {
  const opts = options || {};
  if (!discord) {
    const hint = discordLoadError ? discordLoadError.message : 'discord.js is unavailable';
    throw new Error(`discord.js could not be loaded (${hint}). Run \`npm install\` first.`);
  }
  return new discord.Client({
    intents: intents(),
    partials: [discord.Partials.Channel],
    ...(opts.clientOptions || {}),
  });
}

/** Turn a core payload (`{embeds, attachment}`) into discord.js send options. */
function toMessageOptions(payload) {
  const options = { embeds: payload.embeds || [] };
  if (payload.attachment) {
    options.files = [new discord.AttachmentBuilder(payload.attachment.data, { name: payload.attachment.name })];
  }
  return options;
}

/**
 * The two adapters `handleMessage()` talks to: a first reply (the "Processing"
 * embed) and the final edit of that reply with the result attachment.
 */
function createAdapters(message) {
  return {
    send: async (payload) => message.reply({
      embeds: payload.embeds || [],
      allowedMentions: { repliedUser: false, parse: [] },
    }),
    edit: async (handle, payload) => {
      if (!handle || typeof handle.edit !== 'function') return;
      await handle.edit(toMessageOptions(payload));
    },
  };
}

/** Anything that must not take the process down. */
function installProcessGuards(logger) {
  process.on('unhandledRejection', (reason) => {
    logger('error', `unhandled rejection: ${core.redact(reason && reason.message ? reason.message : reason)}`);
  });
  process.on('uncaughtException', (err) => {
    logger('error', `uncaught exception: ${core.redact(err && err.message ? err.message : err)}`);
  });
}

/**
 * Wire the client up.  Called once, before login.
 *
 * @param {object} client   discord.js client
 * @param {object} [options] { pool, logger, tmpRoot, limits }
 * @returns {{handler: object, pool: object, ready: Promise<object>}}
 */
function attach(client, options) {
  const opts = options || {};
  const logger = opts.logger || defaultLogger;
  const pool = opts.pool || new api.Obfuscator({
    concurrency: core.LIMITS.MAX_CONCURRENT_JOBS,
    timeoutMs: core.LIMITS.JOB_TIMEOUT_MS,
    maxQueue: core.LIMITS.MAX_QUEUED_JOBS,
  });

  let handler = null;

  const onReady = () => {
    if (handler) return;
    handler = core.createHandler({
      obfuscate: (source, runOptions) => pool.run(source, runOptions),
      tmpRoot: opts.tmpRoot,
      limits: opts.limits,
      clientId: client.user ? client.user.id : null,
      // The CDN can refuse an anonymous fetch; the same bot credentials that
      // opened the gateway are accepted for attachment downloads.
      token: opts.token || client.token || process.env.DISCORD_TOKEN || null,
      logger: (level, message) => logger(level, message),
    });
    logger('info', `logged in as ${client.user ? client.user.tag : 'unknown'} (${client.user ? client.user.id : '?'})`);
    logger('info', `accepting \`.l\` commands; ${core.LIMITS.MAX_CONCURRENT_JOBS} concurrent builds, ${core.LIMITS.MAX_QUEUED_JOBS} queued`);
  };

  if (client.isReady && client.isReady()) onReady();
  const ready = new Promise((resolve) => {
    const done = () => {
      onReady();
      resolve(client);
    };
    // `clientReady` is the forward compatible name; `ready` covers older builds.
    client.once('clientReady', done);
    client.once('ready', done);
  });

  client.on('messageCreate', (message) => {
    void onMessage(client, () => handler, message, logger);
  });

  client.on('error', (err) => logger('error', `gateway error: ${core.redact(err && err.message ? err.message : err)}`));
  client.on('warn', (message) => logger('warn', `gateway warning: ${core.redact(message)}`));

  return { handler: () => handler, pool, ready };
}

/**
 * One incoming message.  Never throws: a bot that dies on a bad request is a
 * bot that stops answering everyone else.
 */
async function onMessage(client, getHandler, message, logger) {
  try {
    if (!message || !message.author) return;
    if (message.author.bot) return;                                     // other bots
    if (client.user && message.author.id === client.user.id) return;     // ourselves
    if (core.parseCommand(message.content || '').kind === 'none') return; // not for us

    const handler = getHandler();
    if (!handler) return; // not ready yet: ignore instead of replying oddly

    await handler.handleMessage(message, createAdapters(message));
  } catch (err) {
    const reason = core.redact(err && err.message ? err.message : err);
    logger('error', `request failed: ${reason}`);
    try {
      await message.reply({ embeds: [core.errorEmbed('Internal error: the request could not be completed.')], allowedMentions: { repliedUser: false } });
    } catch (replyError) {
      /* the channel may be gone; nothing else to do */
    }
  }
}

/**
 * Start the bot.
 *
 * @param {object} [options] `{ token, logger, tmpRoot, limits, pool, client }`
 * @returns {Promise<{client: object, pool: object, shutdown: Function}|null>}
 */
async function start(options) {
  const opts = options || {};
  const logger = opts.logger || defaultLogger;

  if (!discord) {
    const hint = discordLoadError ? discordLoadError.message : 'module not found';
    logger('error', `discord.js is required to run the bot (${hint})`);
    logger('info', 'install it with: npm install');
    process.exitCode = 1;
    return null;
  }

  const token = (opts.token !== undefined ? opts.token : process.env.DISCORD_TOKEN || '').trim();
  if (!token) {
    logger('error', 'DISCORD_TOKEN is not set');
    logger('info', 'set DISCORD_TOKEN in .env (the template is .env.example)');
    process.exitCode = 1;
    return null;
  }
  if (!looksLikeToken(token)) {
    logger('warn', 'DISCORD_TOKEN does not look like a Discord bot token; trying anyway');
  }

  installProcessGuards(logger);
  logger('info', 'Studfuscator bot starting');

  const removed = await core.cleanStaleTempDirs(opts.tmpRoot, core.LIMITS.MAX_TEMP_AGE_MS);
  if (removed) logger('info', `removed ${removed} stale job director${removed === 1 ? 'y' : 'ies'}`);

  const client = opts.client || createClient();
  const attached = attach(client, Object.assign({}, opts, { token }));

  const shutdown = async (signal) => {
    logger('info', `shutting down (${signal})`);
    attached.pool.close();
    for (const dir of attached.handler() ? attached.handler().activeDirs : []) {
      try {
        await require('fs/promises').rm(dir, { recursive: true, force: true });
      } catch (err) {
        /* best effort */
      }
    }
    try {
      await client.destroy();
    } catch (err) {
      /* already gone */
    }
  };

  process.once('SIGINT', () => { void shutdown('SIGINT').then(() => process.exit(0)); });
  process.once('SIGTERM', () => { void shutdown('SIGTERM').then(() => process.exit(0)); });

  await client.login(token);
  await attached.ready;
  return { client, pool: attached.pool, shutdown, handler: attached.handler };
}

module.exports = {
  start,
  attach,
  onMessage,
  createClient,
  createAdapters,
  toMessageOptions,
  defaultLogger,
  looksLikeToken,
  intents,
  core,
  api,
  get discord() {
    return discord;
  },
  get discordLoadError() {
    return discordLoadError;
  },
};

if (require.main === module) {
  start().catch((err) => {
    defaultLogger('error', `fatal: ${core.redact(err && err.message ? err.message : err)}`);
    process.exit(1);
  });
}
