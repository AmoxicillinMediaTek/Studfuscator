# Studfuscator

```
  ____    _____   _   _   ____    _____   _   _    ____     ____      _      _____    ___    ____
 / ___|  |_   _| | | | | |  _ \  |  ___| | | | |  / ___|   / ___|    / \    |_   _|  / _ \  |  _ \
 \___ \    | |   | | | | | | | | | |_    | | | |  \___ \  | |       / _ \     | |   | | | | | |_) |
  ___) |   | |   | |_| | | |_| | |  _|   | |_| |   ___) | | |___   / ___ \    | |   | |_| | |  _ <
 |____/    |_|    \___/  |____/  |_|      \___/   |____/   \____| /_/   \_\   |_|    \___/  |_| \_\
```

Lua source protector for **Lua 5.1**. It parses a `.lua` file, compiles it to a
custom register bytecode, and emits a **self-contained Lua program containing a
generated virtual machine** that executes that bytecode. No original source
text, no identifier names and no readable constants survive in the output.

It accepts **Lua 5.1 and Luau** source and decides which one it is looking at
from the source text alone (never from the file extension). Code that is
genuinely valid under both grammars is reported as **Universal (Lua/Luau)** and
takes the direct Lua route. Luau is translated to equivalent Lua 5.1 first, so
every dialect ends up in the same bytecode compiler and the same generated VM.

This is a real compiler + VM, not a string wrapper:

* the front end is a hand-written lexer and recursive-descent parser (never a
  regex over the source),
* the back end is a bytecode compiler for a 52-opcode register ISA that this
  project defines,
* the emitted loader is a per-build generated interpreter for that ISA,
* every protection layer below operates on real compiler structures.

---

## Requirements

* Node.js 16 or newer. The CLI needs no dependencies; the Discord bot needs
  `discord.js` and `dotenv` (`npm install`).
* Lua **5.1** to run the protected output (tested with PUC-Rio Lua 5.1.5).
* Source in **Lua 5.1**, **Luau**, or **Universal (Lua/Luau)** code that is
  valid in both. A Luau program is translated to Lua 5.1, so it runs on the
  same 5.1 interpreter as long as it does not need Luau-only runtime APIs.

## Usage

```
node cli.js sample.lua
node cli.js sample.luau
```

There is exactly one command, and its entry point is `cli.js` (the `studfuscator`
npm bin points at the same file). No flags, no config file, no prompts, no optional
arguments, and no output directory: every protection layer always runs and the
result is always written to `obfuscated.lua` in the project root, overwriting it
on success. The input file is never modified, and the protected program is
written with a leading watermark line followed by **one single line** of code
(like the input, the code loses every comment, indent and line break):

```lua
-- [{studfuscator | .gg/KKDyJPCvXz}]
local ... -- the protected program, all on this one line
```

```
  _____ _             _  __           _           _
 / ____| |           | |/ _|         | |         | |
| (___ | |_ _   _  __| | |_ _   _ ___| |_ ___  __| |
 \___ \| __| | | |/ _` |  _| | | / __| __/ _ \/ _` |
 ____) | |_| |_| | (_| | | | |_| \__ \ ||  __/ (_| |
|_____/ \__|\__,_|\__,_|_|  \__,_|___/\__\___|\__,_|


                 STUDfuscator


[+] Reading input.lua
[+] Detecting source language...
[+] Detected: Universal (Lua/Luau)
[+] Processing source
[+] Minifying source
[+] Compiling custom bytecode
[+] Encrypting constants
[+] Randomizing VM instructions
[+] Sharding instructions
[+] Flattening control flow
[+] Generating protected VM
[+] Applying integrity checks
[+] Writing obfuscated.lua

[SUCCESS] Output: /absolute/path/to/project/obfuscated.lua
```

Universal code parses under both grammars, uses no Luau-only syntax and no
runtime that exists on only one target, so it goes straight to the compiler.
Source that depends on a Lua-only runtime (`io`, `package`, `setfenv`,
`loadstring`, ...) is labelled **Lua 5.1** and also takes the direct path; its
step reads `Parsing Lua source`.

A Luau file logs the detection result and the translation steps, then
continues with the same sequence:

```
[+] Reading input.luau
[+] Detecting source language...
[+] Detected: Luau
[!] Runtime APIs referenced: game, Instance, task, workspace
[+] Luau features: type-annotation x50, compound-assignment x45, if-expression x12, ...
[+] Parsing Luau source
[+] Transpiling Luau to Lua 5.1
[+] Lowered constructs: compound assignment x45, if expression x13, string interpolation x11, ...
[+] Minifying source
[+] Compiling custom bytecode
[+] Encrypting constants
[+] Randomizing VM instructions
[+] Sharding instructions
[+] Flattening control flow
[+] Generating protected VM
[+] Applying integrity checks
[+] Writing obfuscated.lua

[SUCCESS] Output: /absolute/path/to/project/obfuscated.lua
```

The runtime-API line is a `[!]` note, not an error: it lists the globals the
program reads without defining them, so a Luau or Roblox script announces that
it still needs its runtime. See [Language detection and
Luau](#language-detection-and-luau).

The success line always shows the absolute path of the file that was written.
Diagnostics go to the same stream and the exit code is `1`:

| situation | output |
| --- | --- |
| unreadable input | `[!] Cannot read input.lua` |
| unwritable output | `[!] Cannot write obfuscated.lua` |
| input is the output file | `[!] Refusing to overwrite the input file` |
| syntax error | `[!] input.lua:1: unexpected symbol near '='` |
| Lua 5.2 syntax | `[!] input.lua:2: labels ('::') are Lua 5.2 syntax; the Studfuscator VM targets Lua 5.1` |
| Lua 5.3 operator | `[!] input.lua:1: '//' (floor division) is Lua 5.3 syntax; the Studfuscator VM targets Lua 5.1` |
| Lua 5.2/5.3 escape | `[!] input.lua:1: \z escapes require Lua 5.2; the Studfuscator VM targets Lua 5.1` |
| unknown Luau attribute | `[!] input.luau:1: unknown attribute '@bogus'` |
| malformed Luau type | `[!] input.luau:1: '}' expected near '='` |
| `goto` in either dialect | `[!] input.luau:1: 'goto' is Lua 5.2 syntax; the Studfuscator VM targets Lua 5.1` |

The build is deterministic only when a seed is passed through the API; the CLI
derives a fresh seed from the clock, so **two runs of the same input produce
different files** (different opcodes, slots, masks, shard keys, block order,
constant layout, cipher stream and generated identifiers).

## Web

A local page for the same pipeline lives in `web/`. Paste Lua or Luau, press
Obfuscate, and copy or download the protected `obfuscated.lua`.

```sh
cd web
npm install
npm start
# http://localhost:3000
```

The root script `npm run web` starts it too. The server exposes
`POST /api/obfuscate`, keeps submitted code in memory, does not execute it and
does not touch the Discord bot. The included `vercel.json` and
`web/api/obfuscate.js` deploy the same page and endpoint to Vercel; see
`web/README.md` for both root-directory layouts. Implementation notes and the
endpoint contract are there too.

## Language detection and Luau

The dialect is decided by the **source text**, never by the file name: a
`.luau` file that only uses plain Lua is Universal, and a `.lua` file containing
Luau syntax is still translated. `src/language-detector.js` is the single
implementation used by the CLI, the Discord bot and the API. It reports one of
three labels:

| label | meaning |
| --- | --- |
| **Universal (Lua/Luau)** | parses under both the strict Lua 5.1 grammar and the Luau grammar, uses no Luau-only syntax/semantics, and needs no runtime that exists on only one target |
| **Luau** | uses Luau syntax or language features, or depends on the Roblox/Luau runtime (`game`, `workspace`, `Instance`, `task`, `typeof`, ...) |
| **Lua 5.1** | valid 5.1 that is not portable to the Luau target: Luau's grammar rejects it, or it depends on Lua-only runtime features (`io`, `package`, `setfenv`, `loadstring`, ...) |

Detection is AST based and runs cheapest first:

1. a token scan for syntax that only exists in Luau (`::`, `->`, `?`, `@`,
   `//`, `//=`, `+=`, `-=`, `*=`, `/=`, `%=`, `^=`, `..=`, string
   interpolation),
2. a strict Lua 5.1 parse,
3. a full Luau parse and a comparison of both ASTs; success under both with no
   Luau-only semantic (`for k, v in t do` generalized iteration) is Universal,
4. runtime analysis for names the program reads without binding them. A
   Roblox/Luau-only name selects Luau, a Lua-only name selects Lua 5.1.

`loadstring`, `getfenv`, `setfenv` and `newproxy` exist in Roblox too, so a
script that calls them alongside Roblox names (`game`, `Instance`, `task`, ...)
is classified as Luau instead of being rejected as ambiguous. Names that Roblox
genuinely does not provide (`io`, `package`, `module`, `loadfile`, `dofile`)
still conflict.

The shared async entry point used for standalone detection is:

```js
const { detectLanguage } = require('./src/language-detector');

const { language, dialect, compatible } = await detectLanguage(source, {
  filename: 'input.lua',
});
// language   -> 'Universal (Lua/Luau)' | 'Lua 5.1' | 'Luau'
// dialect    -> 'universal' | 'lua' | 'luau'
// compatible -> ['Lua 5.1', 'Luau'] | ['Lua 5.1'] | ['Luau']
```

If the source needs Lua-only and Luau/Roblox-only runtimes at the same time the
detector raises `ERR_AMBIGUOUS_LANGUAGE` with both name lists instead of
guessing. When both parses fail, the message comes from the pass that got
furthest, so a Lua file still reports the error a Lua programmer expects. For a
Luau file the detector also collects the feature tags it saw, the runtime
globals, and how much type syntax it dropped.

Luau then goes through `src/luau-parser.js` → `src/luau-transpiler.js` →
`src/lua51-generator.js` and rejoins the identical pipeline:

| Luau construct | lowering to Lua 5.1 |
| --- | --- |
| type annotations, aliases, `export type`, generics, function/table/union/intersection/optional types | parsed and validated, then dropped — they never reach the output |
| `x :: T` cast | the expression, unwrapped |
| compound assignment (`+=`, `-=`, `*=`, `/=`, `//=`, `%=`, `^=`, `..=`) | a plain assignment; a call or index target is evaluated once into temporaries, so `t[f()] += 1` calls `f` once |
| `//` floor division | `math.floor(a / b)` |
| `continue` | a one-shot `repeat ... until true` wrapper with a flag, so `break` still leaves the loop |
| string interpolation `` `x={x}` `` | a `..` chain over `tostring(...)` (not `string.format`, which cannot format `nil`, booleans or tables) |
| if-expression `if c then a else b` | an immediately invoked function (not `and`/`or`, which is wrong for `false`/`nil` branches) |
| generalized iteration `for k, v in t do` | a runtime dispatcher that handles `__iter`, plain tables, `next`, `pairs`/`ipairs` and iterator triples |
| `@native`, `@checked`, `@deprecated`, `const` | accepted; `const` binds a normal local and the attributes are validated then discarded |

Lowered code is re-parsed with the strict Lua 5.1 parser before it reaches the
compiler, so a transpiler bug cannot produce a broken build (it raises
`internal error: transpiled output is not valid Lua 5.1` instead of writing
something that will not load).

**Syntax only.** `game:GetService`, `Instance.new`, `task.wait`, `workspace`,
`script`, `typeof` and friends are *runtime* names. Lua 5.1 does not provide
them and Studfuscator does not invent replacements for them: they stay ordinary
global reads, the detector lists them in a `[!]` note, and the protected
program still needs whatever runtime the original needed (Roblox, or your own
shim). A Roblox script that uses no Luau syntax is still classified **Luau**, not
Universal, because it needs the Roblox/Luau runtime; it takes the direct Lua
path because no translation is required.

## Minification

Minification is not optional and never runs as text substitution: it runs in the
middle of the pipeline, on the real token stream produced by the lexer
(`src/minifier.js`), right after the source has been parsed once to prove it is
valid Lua.

* Comments, whitespace and redundant `;` separators are dropped; strings,
  escapes, long strings, long comments, numeric formats and operator boundaries
  are preserved exactly.
* Tokens are re-joined with the smallest separator that keeps them apart, so
  `end`+`print` becomes `end print` while `a`+`b` becomes `a b` and `a`+`..`+`b`
  cannot fuse into `a...b`.
* The result is verified before it is used: the tokens are re-lexed and compared
  one by one, and the minified text is parsed again and compared against the
  original AST shape. If either check fails, the minifier retries with forced
  separators and finally falls back to the untouched source, so a build can
  never be broken by minification.

On this project's corpus (31 programs) the minifier removes 16.6% of the bytes
(34.9 KB to 29.1 KB) with no case falling back, and `sample.lua` shrinks from
30.1 KB to 25.0 KB (16.8%).

The same minifier folds the **generated** program onto a single line before it
is written. The VM source is produced with readable layout, then run through the
minifier, so `obfuscated.lua` is the `-- [{studfuscator | .gg/KKDyJPCvXz}]`
watermark line plus one line of about 340 KB for `sample.lua`
(345 468 bytes, 1.2% shorter than the unminified build). Comments,
indentation and newlines disappear (the watermark is prepended afterwards, so
it is kept); a single space is written
only where two tokens would otherwise merge, which is why the folded file still has to be
verified -- and it is: the output is re-lexed and re-parsed exactly like a
minified input, and the result is rejected if a single token or tree node
changed. Only newlines that are part of a long string can survive.

## Library API

The CLI is a thin wrapper over one function:

```js
const { obfuscate } = require('./cli.js');

const { lua, stats, minified } = obfuscate(source, { name: 'input.lua', seed: 1234 });
// lua      -> the watermark line plus the protected program on one line
//             (write it as latin1)
// minified -> { source, before, after, removed, fallback } for the input
// stats    -> { language, dialect, compatible, original, source, minified,
//               protos, constants, instructions, chunks, bytes, lines,
//               packed: { before, after, fallback },
//               luau: { features, lowered, runtime } | null }

const { compactOutput } = require('./cli.js');
compactOutput(lua); // { lua, before, after, lines, fallback } - fold any Lua source
```

`seed` fixes the randomization for reproducible builds; omit it for a fresh
build every time. `name` is only used in diagnostics.

`src/api.js` exposes the same pipeline behind an async, validated entry point
(the Discord bot uses it) - see [Programmatic use](#programmatic-use).

## Discord bot

`bot.js` exposes the same engine as a Discord bot: send `.l <code>`, or attach
a `.lua` / `.luau` / `.txt` file and send `.l`, and the reply carries
`obfuscated.lua` as an attachment. It is not a second obfuscator - the bot
calls `src/api.js`, which calls the pipeline `cli.js` uses.

### Setup

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications),
   add a **Bot** user and copy the token.
2. On the **Bot** page enable **Message Content Intent**. Without it the bot
   never sees the code that is sent to it.
3. Install and configure:

```bash
npm install
cp .env.example .env     # then edit .env and set DISCORD_TOKEN=...
npm run bot
```

Invite the bot with the `bot` scope and the *Send Messages* and *Attach Files*
permissions (the minimal permission integer is `52224`), then start it with
`npm run bot`. `npm start` keeps running the CLI through the `studfuscator.js`
alias, so both entry points share one implementation.

### Commands

| message | what happens |
| --- | --- |
| `.l print("hi")` | obfuscates the inline code |
| `.l` plus an attached `.lua`, `.luau` or `.txt` | obfuscates the file |
| `.l` with a Markdown fenced block | the fence and its `lua`/`luau` info string are stripped |

Lua 5.1, Luau and Universal (Lua/Luau) code are all accepted. The language is
detected from the source text itself by the same module as the CLI, and the
reply shows the identical label (`Language: Universal (Lua/Luau)`,
`Language: Luau` or `Language: Lua 5.1`).

Every successful bot build also posts the generated `obfuscated.lua` to
[Rubiš](https://rubis.app) as a private scrap and includes its actual
`view_with_key` URL in the reply. Rubiš free-plan scraps are limited to 3 MB;
if that limit, a service error or a network problem prevents the upload, the
local obfuscation still succeeds and the reply says the Rubiš upload failed
while attaching the generated file. The bot sends the generated UTF-8 source as
`text/plain` to the documented [Rubiš v2 OpenAPI endpoint](https://api.rubis.app/v2/swagger.json).

### Limits

| limit | value |
| --- | --- |
| attachment size | 5 MB |
| inline code size | 100 KB |
| file types | `.lua`, `.luau`, `.txt` |
| cooldown | one job per user every 10 s |
| concurrency | 2 builds at a time, 16 queued |
| job timeout | 120 s |

Every request gets its own `mkdtemp` directory which is always removed again,
attachment URLs must be Discord CDN URLs, downloads are size-capped and
aborted on a timer, and file names are sanitised. Downloads identify as
`DiscordBot`, send the bot token when one is configured (Discord's CDN can
reject anonymous fetches), fall back from the CDN URL to the proxy URL, and
retry once on a transient failure; an upload called
`../../etc/passwd.lua` is written as `passwd.lua` inside the job directory. The
bot token is never logged or echoed, and builds run on worker threads so one
long job cannot stall the gateway heartbeat.

### Architecture

```
message  ->  bot.js                 discord.js client, intents, adapters, shutdown
             src/bot-core.js        command parsing, validation, embeds, cooldown, temp dirs
             src/api.js             obfuscate(source) -> { code, language, stats, steps }
             src/rubis-client.js    private Rubiš scrap creation and response validation
             src/obfuscate-worker.js runs one build on a worker thread
             cli.js                 the pipeline itself (unchanged)
```

`src/bot-core.js` holds everything that does not need a Discord connection, so
the whole request path is testable without a token or a network: `npm run
test:bot` drives it with stub adapters and fake CDN responses.

### Programmatic use

```js
const { obfuscate, obfuscateInWorker, Obfuscator } = require('./src/api.js');

const { code, language, stats, steps } = await obfuscate(source, { name: 'input.lua' });
await obfuscateInWorker(source);              // same build, off the event loop

const pool = new Obfuscator({ concurrency: 2, maxQueue: 16 });
const result = await pool.run(source);       // ERR_QUEUE_FULL when the queue is full
await pool.close();
```

`api.js` rejects empty input (`ERR_EMPTY_SOURCE`), input of the wrong type
(`ERR_INVALID_SOURCE`) and oversized input (`ERR_SOURCE_TOO_LARGE`). Like the
CLI it never executes the source it is given - it only parses, transpiles,
compiles and rewrites it.

## Pipeline

`obfuscate(source, {name, seed})` in `cli.js` runs these passes in
order, and CLI output mirrors the same steps:

| step | module | what happens |
| --- | --- | --- |
| 1 | `src/language-detector.js` | decides Universal (Lua/Luau), Lua 5.1 or Luau from the source AST, feature tags and runtime globals |
| 2 | `src/parser.js` | (Lua) lex + parse to an AST; 5.2/5.3 syntax is rejected with a targeted message |
| 2′ | `src/luau-parser.js` | (Luau) the same parser with the Luau grammar layered on it; types are validated and dropped |
| 3 | `src/luau-transpiler.js` + `src/lua51-generator.js` | (Luau) lower runtime constructs to Lua 5.1 and emit source, verified by re-parsing |
| 4 | `src/minifier.js` | token-based minification, verified by re-lexing and re-parsing before it is accepted |
| 5 | `src/macro-processor.js` | expands the six `STUD*` macros as AST rewrites |
| 6 | `src/compiler.js` | AST → register bytecode prototypes (closures, upvalues, multi-value calls) |
| 7 | `src/constant-encryption.js` | constant pool reordering, encryption, hidden metadata |
| 8 | `src/instruction-randomizer.js` | code padding with real instructions, operand range validation |
| 9 | `src/instruction-sharding.js` | plans the shard geometry (sizes, keys, prototype order) |
| 10 | `src/control-flow.js` | basic-block split + control-flow flattening |
| 11 | `src/instruction-sharding.js` | cuts the flattened streams into random-keyed shards |
| 12 | `src/vm-generator.js` | emits the VM, integrity seal and runtime guards |
| 13 | `src/minifier.js` | folds the generated program onto one line, verified the same way |

`obfuscate()` returns `{ lua, stats }` where `stats` reports the detected
`language` label, the internal `dialect` (`universal`, `lua` or `luau`), the
`compatible` target list, the input and minified sizes, prototypes, constants,
instructions, chunks and output size, plus a `luau` record (features found,
constructs lowered, runtime globals) for Luau input and `null` otherwise.

## Bytecode and VM design

* **Register machine, 4 operands per instruction**, each operand declared with a
  role (`R` register, `K` constant, `U` upvalue, `P` parameter, `I` immediate,
  `B` flattening block id, `X` unused). Roles make every later pass safe: a pass
  knows exactly which operands are rewritten.
* **Instructions are 5 words**: one encoded opcode plus four encoded operands,
  each in its own physical slot with its own affine map modulo `2^24`.
* **Heap-boxed locals.** Every lexical local lives in a cell (`{}` + `[1]`), so
  closures, loop-variable capture, recursion and `repeat` scoping behave exactly
  like Lua 5.1 without a separate upvalue-opening algorithm.
* **Multi-value calls.** Fixed-result calls write registers directly; calls and
  `...` in a variable position return a `{n = count, ...}` list that later
  instructions spread with `GETVR`/`TOVR`, matching Lua 5.1 adjustment rules.
* **Prototypes.** A table of prototype records (shards, block table, upvalue
  descriptors, parameter count, vararg flag) with permuted physical slots, so a
  `CLOSURE` instruction carries a per-build index rather than a readable one.
* **Handler convention.** Each handler returns `nil` (advance to `pc + 1`), a
  number (absolute `pc` of a jump), or a table (function return values).
* **One decode pass per shard.** Shards are decoded once into a plain table of
  decoded instructions, cached per prototype, so the interpreter loop itself is
  arithmetic-free: the loop only indexes the cache and calls the handler.

## Protections

0. **Minification** — comments, whitespace and redundant separators are removed
   from the real token stream, so the protected file carries no formatting or
   comment hints about the original program, and the bytecode is compiled from
   the minified text. The emitted program is folded onto one line the same way,
   so it has no structure to read either: no comments, no indentation, no line
   breaks.
1. **Instruction randomization** — fresh opcode numbering per build, random
   permutation of the four operand slots, a distinct affine map
   (`x ↦ (x + add) · mul mod 2^24` with odd `mul`) per slot, junk values in
   unused slots, and real no-op instructions inserted into the stream.
2. **Instruction sharding** — code is cut into shards of a random size (4–20
   instructions), each shard keyed with a random integer; the shard table is
   stored in random order, the key list in another random order, and the
   prototype table is permuted with closure indices rewritten to match.
3. **Control-flow flattening** — each function is split into basic blocks,
   blocks are emitted in random order, and every jump target is expressed as a
   block id resolved through the prototype's block table (`BT`). The entry block
   is kept first.
4. **Constant encryption** — every string and number constant moves into a
   reordered pool and is stored in a packed, position-dependent cipher stream
   with per-entry keys and random padding. Metadata (type, length, key) is
   hidden behind its own affine map. Values are decrypted lazily on first use and
   cached, so hot constants cost one table lookup.
5. **HMAC authentication** — a generated, dependency-free Lua 5.1 SHA-256 and
   HMAC-SHA-256 verifier serializes the final instruction shards, constant
   cipher, masks, opcode map, VM fields and dispatch keys, then verifies them
   before dispatcher construction. The polynomial seal remains as an
   additional runtime check.
6. **Runtime checks** — dispatch-table validation, affine-mask validation, a
   redundant independent decode probe, audit throttling over virtual calls, and
   a call-depth guard.
7. **Fail-safe tamper response** — integrity and runtime failures raise an
   ordinary Lua error with a random per-build hex string. Nothing destructive
   happens: no file access, no environment mutation, no infinite loops.
8. **Fresh randomization per build** — generated identifiers, opcode ids, slot
   order, mask constants, shard keys and sizes, block order, constant layout,
   cipher keystream and error text all differ between builds.

### HMAC key limitation

Offline output embeds the HMAC key and expected MAC so the standalone Lua 5.1
program can verify itself without Node.js or an external module. This detects
accidental corruption and limited edits, but the key can be extracted from the
generated source. It does not provide strong authenticity against an attacker
who can inspect and rewrite that source. Genuine authenticity requires an
external trusted verifier or a server-held key; the current CLI has no online
verification service. A host can inject a trusted
`STUDFUSCATOR_VERIFY_HMAC(buildIdBytes, payloadBytes, macBytes)` function before
loading the chunk. The generated VM calls it after local HMAC verification and
rejects unless it returns `true`; the host function can check a server-held
manifest or contact a trusted service. With no hook present, offline embedded
key verification remains active.

## Macros

Six compile-time macros are expanded by `src/macro-processor.js` as AST
rewrites; they are not runtime library calls and leave no trace in the output.

| macro | form | expansion |
| --- | --- | --- |
| `STUDNUMBERS` | `STUDNUMBERS(expr)` | number literals become exact arithmetic reconstructions; runtime values pass through an identity chain (`x * 4 / 4 * 2 / 2`) so the value is unchanged |
| `STUDSTRING` | `STUDSTRING("...")` | the literal is split into fragments and rebuilt with concatenation |
| `STUDFUNCTIONS` | `STUDFUNCTIONS(function ...)` | the function expression is wrapped in an immediately invoked identity call |
| `STUDVARIABLES` | `STUDVARIABLES(v)` / `STUDVARIABLES(v, new)` | read form evaluates `v` through a helper; write form evaluates to `new`, so `v = STUDVARIABLES(v, new)` assigns |
| `STUDTABLES` | `STUDTABLES({...})` | the table constructor is routed through a helper call, with decoy reads removed |
| `STUDCONTROLFLOW` | `STUDCONTROLFLOW(c)` / `STUDCONTROLFLOW(c, a, b)` | a select-style wrapper that returns `1`/`0`, or `a`/`b`, depending on `c` |

Macros compose with each other and with all normal Lua constructs; a macro name
is treated as a normal identifier when it is not called, and user variables that
merely start with `STUD` are untouched.

## Language support

Three detection results are possible, chosen per file from the source itself:
**Universal (Lua/Luau)** (valid in both, direct path), **Lua 5.1** (direct
path) and **Luau** (translated to Lua 5.1 first, see
[Language detection and Luau](#language-detection-and-luau)). The full
**Lua 5.1** grammar is supported: locals and blocks, all operators and
precedence, `while`/`repeat`/numeric and generic `for`, `break`, functions,
methods and `:`, varargs, multiple assignment and multiple returns, table
constructors, `nil`/`true`/`false`, long strings and comments, numeric and
string literals with escapes, metatables, coroutines, `pcall`/`error`,
`loadstring`, `getfenv`/`setfenv`, and every standard library function (globals
are looked up dynamically, so they are not renamed or restricted).

String escapes follow the **5.1 rules exactly**: `\a \b \f \n \r \t \v \\ \" \'`,
`\ddd` (up to three decimal digits, error above 255) and a backslash-newline are
special, and any other escaped character denotes itself — so `"\x41"` is the
four byte string `x41` and `"\q"` is `q`, just like the reference interpreter.

Rejected with a clear message because they do not exist in 5.1 (and are not
Luau either): `goto` and labels, bitwise operators, and 5.2+ attributes such as
`local x <const>`, which produce a normal syntax error. `//` and the `\z` and
`\u{}` escapes are accepted *as Luau* — in Lua 5.1 source they are rejected
with a message pointing at the dialect, and in Luau source they are lowered to
Lua 5.1 equivalents.

Roblox/Luau runtime names (`game`, `workspace`, `script`, `Instance`, `task`,
`typeof`, `bit32`, `utf8`, `buffer`, `Vector3`, ...) are never renamed, shadowed
or reinterpreted: the protected program reads them exactly like the original,
and they only exist if the runtime provides them.

## Limitations

* **Target is Lua 5.1 only** — the emitted VM uses 5.1 semantics (`unpack`,
  `getfenv`, `__len` on tables not honoured, etc.).
* **Luau is translated, not emulated.** Syntax is lowered to Lua 5.1, but
  Luau-only runtime behaviour (Roblox APIs, `typeof`, `bit32`, the Luau
  standard library, native code generation, the Luau debug and coroutine
  differences) is not provided. A translated program still needs its runtime.
* **Error message positions change.** Protected functions correspond to the
  generated file, so `error(msg)` used with the default level, failed `assert`,
  and runtime errors report positions inside `obfuscated.lua` — and because the
  protected code is a single line below the watermark, the reported line is
  always `2`. Message text itself is
  preserved; use `error(msg, 0)` when the text must be byte-identical.
* **`debug` introspection shows VM frames** (`debug.getinfo`, `debug.traceback`
  see the interpreter, not the original functions), and `string.dump` on a
  protected function dumps VM internals.
* **Compile-time only.** Anything constructed at runtime from source text (for
  example `loadstring("...")` on a string embedded in the program) is compiled
  by Lua, not by Studfuscator — though such strings are themselves encrypted.
* **Not cryptography.** Bytecode encryption and sharding raise the cost of
  reading and patching the program; they do not make it mathematically
  impossible to recover. Do not protect secrets with it.

## Tests

```
npm test                          # corpus + sample.lua + sample.luau + bot workflows
npm run test:corpus               # test/cases only
npm run test:sample               # sample.lua only
npm run test:luau                 # sample.luau only
npm run test:bot                  # bot workflow only (no token, no network)
node test/run-tests.js 31         # one corpus case (substring filter)
```

All harnesses auto-detect a Lua interpreter (`lua5.1`, `lua5`, `lua`, `luajit`).

**`test/run-tests.js`** runs every file in `test/cases/`:

1. runs the original with the reference interpreter to capture stdout and exit
   status (macro cases get plain-Lua stand-ins for the six macros so the
   reference run is meaningful),
2. obfuscates the source with four different seeds via `obfuscate()`,
3. runs each build in the generated VM and requires **byte-identical stdout and
   the same exit status**,
4. requires that two seeds never produce identical output, that the output is
   not suspiciously small, that it is the watermark line plus one code line,
   and that no declared
   identifier of five characters or more from the original survives anywhere in
   a build.

Current corpus: 31 programs, run with four seeds each (124 obfuscated runs).

**`test/run-sample-tests.js`** is the end-to-end acceptance workflow built on
`sample.lua`, a single self-checking program of ~1000 lines that covers 25
feature areas (variables and literals, arithmetic, concatenation, conditionals,
numeric/generic/`while`/`repeat` loops, functions, recursion, closures and
upvalues, varargs and multiple returns, tables and the table library,
metatables and metamethods, string escapes and long strings, the string library,
coroutines, `pcall`/`xpcall`/`error`, logical operators and comparisons, math
edge cases including `inf`/`nan`, large constant collections, deeply nested
expressions, and the `STUD*` macros). It prints one line per area plus a final
deterministic summary (`sections`, `checks`, `failures`, `fingerprint`) and
exits non-zero if any of its own 300+ checks fail.

The workflow then:

1. runs the sample with the reference interpreter twice and requires identical
   output, a `failures: 0` self report and as many section headers as the
   summary claims,
2. obfuscates the sample once per seed in `SEEDS` and requires every build to
   reproduce the reference stdout, stderr and exit status exactly,
3. loads each build with `loadfile` to prove it is a valid Lua chunk, requires
   every build to be the watermark line plus one code line, and requires all
   builds to differ byte for byte,
4. runs the CLI end to end, checks the `[SUCCESS] Output: <absolute path>` line
   and that the file it wrote behaves identically,
5. re-hashes `sample.lua` and fails if the input changed during the run.

**`test/run-luau-tests.js`** covers the Luau path end to end, and never trusts
the file name:

1. **Detection.** Ten universal probes (print, functions, tables, loops,
   closures, generic `for`, multiple returns, metatables, library calls and
   `require`)
   must report `Universal (Lua/Luau)` with both targets; three Lua-only
   runtime probes must report `Lua 5.1`; three Roblox-runtime probes must
   report `Luau`, not Universal; and seventeen Luau probes must be classified as
   Luau *and* report the feature they were written to exercise. Mixed
   Lua-only/Luau-only runtime requirements must raise
   `ERR_AMBIGUOUS_LANGUAGE`. The same text is detected once as `x.lua` and once
   as `x.luau` and must come out the same, so the extension cannot influence the
   result. `sample.luau` must report its sixteen feature tags and its four
   runtime globals.
2. **Transpilation.** The sample is parsed, lowered and re-parsed with the
   strict Lua 5.1 parser, must contain no `::`, `->`, backtick or `//`
   leftovers, and the transpiled text must itself be detected with no Luau
   syntax features (it remains Luau because of its Roblox runtime names). It
   then has to run on a stock interpreter and report
   `failures: 0` for its own 100+ checks, twice, with identical output.
3. **Builds.** Three seeds, each required to report `Luau`, to record lowered
   constructs, to be the watermark line plus one code line, to load with
   `loadfile`, to differ from the other builds, and to reproduce the transpiled reference stdout, stderr and
   exit status byte for byte.
4. **Runtime references.** A probe using `game:GetService`, `Instance.new`,
   `task.wait` and `workspace` must keep every one of those calls verbatim in
   the transpiled source, add no runtime helper, print `game=nil ...` on plain
   Lua 5.1, and print the same through the obfuscator.
5. **Errors.** Unknown attributes, malformed interpolations, `local x: = 1`, a
   table type typo, an unfinished string, plain Lua syntax errors and `goto`
   must each raise a located message, and a failed build must leave
   `obfuscated.lua` untouched.
6. **CLI.** `node cli.js sample.luau` must log detection, the Luau
   features, parsing, transpilation and the lowered constructs in that order
   before the unchanged protection steps, warn about the runtime APIs, print the
   absolute `[SUCCESS] Output:` path, and the file it wrote must behave like the
   reference. Universal source is checked to report
   `Detected: Universal (Lua/Luau)` and `Processing source`; Lua-only source is
   checked to report `Detected: Lua 5.1` and `Parsing Lua source`; neither is
   ever transpiled. The bot suite additionally builds the same four sources
   through the CLI and the bot and requires identical labels.

Result on Lua 5.1.5:

```
31/31 cases passed        (124 obfuscated runs compared against the reference)
sample: all checks passed (3 builds of 3 seeds)
luau:   all checks passed (3 builds of 3 seeds)
```

A wider fuzz run (8 random seeds x 31 cases = 248 runs) matches on every
non-macro case; macro cases are covered by the suite's reference prelude.

## Performance

The protected program is interpreted by a VM written in Lua, so compute-heavy
code is slower than native Lua; library-bound code is much closer because the
work happens in C.

Measured on this machine with PUC-Rio Lua 5.1.5 (`loop`: 200 000 iterations of
`s = s + i`; `mixed`: 300 000 arithmetic iterations, `fib(18)` and a
`table.concat` of 2 000 strings):

| program | native | protected |
| --- | --- | --- |
| `loop` | 0.03 s | ~1.0 s |
| `mixed` | 0.04 s | ~1.8 s |

Practical build cost: the 414-line stress case compiles to ~180 KB of Lua in
about half a second.

## Layout

```
cli.js                       CLI + pipeline orchestration
studfuscator.js              alias for cli.js, the `npm start` entry point
bot.js                       Discord bot (discord.js v14, `.l` prefix)
package.json                 npm test / npm run build / npm run bot
.env.example                 template for DISCORD_TOKEN
sample.lua                   self-checking acceptance program (25 feature areas)
sample.luau                  the same idea for Luau (14 areas, 100+ checks)
obfuscated.lua               the only file the CLI writes (project root)
web/dev-server.js            local HTTP server over src/api.js
web/public/                  page, styles and client script (CodeMirror editor)
web/README.md                web setup, endpoint and limits
src/language-detector.js     Universal/Lua 5.1/Luau detection from the source AST
src/parser.js                lexer and recursive-descent parser for Lua 5.1
src/luau-parser.js           Luau grammar (types, casts, if-expressions, ...)
src/luau-transpiler.js       Luau AST -> Lua 5.1 AST lowerings
src/lua51-generator.js       precedence-correct AST -> Lua 5.1 source emitter
src/minifier.js              token-based minifier with re-lex/AST verification
src/compiler.js              AST -> register bytecode compiler
src/bytecode.js              ISA definition, operand roles, encoding limits
src/instruction-randomizer.js padding, junk operands, opcode/slot/mask plan
src/instruction-sharding.js  shard planning, cutting, keying, prototype permutation
src/control-flow.js          basic blocks and control-flow flattening
src/constant-encryption.js   constant pool encryption and metadata hiding
src/integrity.js             polynomial seal over code, cipher and metadata
src/hmac.js                  Node-side HMAC-SHA-256 generation and verification
src/anti-tamper.js            deterministic VM payload encoding and MAC metadata
src/lua-crypto-generator.js  pure Lua 5.1 SHA-256/HMAC implementation generator
src/runtime-checks.js        dispatch/mask validation, probe, depth guard
src/macro-processor.js       AST expansion of the six STUD* macros
src/vm-generator.js          emits the virtual machine and loader
src/utils.js                 deterministic RNG, name generator, helpers
src/api.js                   promise-based API: obfuscate, obfuscateInWorker, pool
src/obfuscate-worker.js      worker_threads entry point for one build
src/bot-core.js              Discord-free bot logic: parsing, limits, embeds, temp dirs
test/run-tests.js            corpus parity test harness
test/run-sample-tests.js     sample.lua acceptance workflow
test/run-luau-tests.js       sample.luau / detection / transpiler workflow
test/anti-tamper.test.js      Node HMAC vectors and tamper checks
test/run-lua-hmac.js          generated Lua HMAC vectors and VM-table tamper checks
test/run-bot-tests.js        bot workflow: parsing, downloads, embeds, isolation
test/rubis-client.test.js   Rubiš schema, privacy, timeout and failure handling
test/run-web-tests.js       web server static files, endpoint and errors
test/cases/*.lua             31 reference programs
LICENSE                      MIT licence text
```

## License

MIT. The full text is in [`LICENSE`](LICENSE):

```
MIT License

Copyright (c) 2026 Studfuscator contributors
```

Programs you protect with Studfuscator are yours: the licence covers the
obfuscator's own source, not the output it generates.
