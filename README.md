# Studfuscator

Lua source protector for **Lua 5.1**. It parses a `.lua` file, compiles it to a
custom register bytecode, and emits a **self-contained Lua program containing a
generated virtual machine** that executes that bytecode. No original source
text, no identifier names and no readable constants survive in the output.

This is a real compiler + VM, not a string wrapper:

* the front end is a hand-written lexer and recursive-descent parser (never a
  regex over the source),
* the back end is a bytecode compiler for a 52-opcode register ISA that this
  project defines,
* the emitted loader is a per-build generated interpreter for that ISA,
* every protection layer below operates on real compiler structures.

---

## Requirements

* Node.js 16 or newer (build time only, no dependencies).
* Lua **5.1** to run the protected output (tested with PUC-Rio Lua 5.1.5).

## Usage

```
node studfuscator.js input.lua
```

There is exactly one command. No flags, no config file, no prompts, no optional
arguments, and no output directory: every protection layer always runs and the
result is always written to `obfuscated.lua` in the project root, overwriting it
on success. The input file is never modified, and the protected program is
written as **one single line** (like the input, it loses every comment, indent
and line break).

```
  _____ _             _  __           _           _
 / ____| |           | |/ _|         | |         | |
| (___ | |_ _   _  __| | |_ _   _ ___| |_ ___  __| |
 \___ \| __| | | |/ _` |  _| | | / __| __/ _ \/ _` |
 ____) | |_| |_| | (_| | | | |_| \__ \ ||  __/ (_| |
|_____/ \__|\__,_|\__,_|_|  \__,_|___/\__\___|\__,_|


                 STUDfuscator


[+] Reading input.lua
[+] Parsing Lua source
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

The build is deterministic only when a seed is passed through the API; the CLI
derives a fresh seed from the clock, so **two runs of the same input produce
different files** (different opcodes, slots, masks, shard keys, block order,
constant layout, cipher stream and generated identifiers).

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
minifier, so `obfuscated.lua` is one line of about 340 KB for `sample.lua`
(345 468 bytes, one line, 1.2% shorter than the unminified build). Comments,
indentation and newlines disappear; a single space is written only where two
tokens would otherwise merge, which is why the folded file still has to be
verified -- and it is: the output is re-lexed and re-parsed exactly like a
minified input, and the result is rejected if a single token or tree node
changed. Only newlines that are part of a long string can survive.

## Library API

The CLI is a thin wrapper over one function:

```js
const { obfuscate } = require('./studfuscator.js');

const { lua, stats, minified } = obfuscate(source, { name: 'input.lua', seed: 1234 });
// lua      -> the protected program, one line (write it as latin1)
// minified -> { source, before, after, removed, fallback } for the input
// stats    -> { protos, constants, instructions, chunks, bytes, lines,
//               packed: { before, after, fallback } }

const { compactOutput } = require('./studfuscator.js');
compactOutput(lua); // { lua, before, after, lines, fallback } - fold any Lua source
```

`seed` fixes the randomization for reproducible builds; omit it for a fresh
build every time. `name` is only used in diagnostics.

## Pipeline

`obfuscate(source, {name, seed})` in `studfuscator.js` runs these passes in
order, and CLI output mirrors the same steps:

| step | module | what happens |
| --- | --- | --- |
| 1 | `src/parser.js` | lex + parse to an AST; 5.2/5.3 syntax is rejected with a targeted message |
| 2 | `src/minifier.js` | token-based minification, verified by re-lexing and re-parsing before it is accepted |
| 3 | `src/macro-processor.js` | expands the six `NUC*` macros as AST rewrites |
| 4 | `src/compiler.js` | AST → register bytecode prototypes (closures, upvalues, multi-value calls) |
| 5 | `src/constant-encryption.js` | constant pool reordering, encryption, hidden metadata |
| 6 | `src/instruction-randomizer.js` | code padding with real instructions, operand range validation |
| 7 | `src/instruction-sharding.js` | plans the shard geometry (sizes, keys, prototype order) |
| 8 | `src/control-flow.js` | basic-block split + control-flow flattening |
| 9 | `src/instruction-sharding.js` | cuts the flattened streams into random-keyed shards |
| 10 | `src/vm-generator.js` | emits the VM, integrity seal and runtime guards |

`obfuscate()` returns `{ lua, stats }` where `stats` reports prototypes,
constants, instructions, chunks and output size.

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
5. **Integrity seal** — a polynomial seal over the encoded instruction words,
   the cipher stream and the metadata is recomputed at load time. Any byte edit
   to a shard word, key or constant breaks the seal.
6. **Runtime checks** — dispatch-table validation, affine-mask validation, a
   redundant independent decode probe, audit throttling over virtual calls, and
   a call-depth guard.
7. **Fail-safe tamper response** — integrity and runtime failures raise an
   ordinary Lua error with a random per-build hex string. Nothing destructive
   happens: no file access, no environment mutation, no infinite loops.
8. **Fresh randomization per build** — generated identifiers, opcode ids, slot
   order, mask constants, shard keys and sizes, block order, constant layout,
   cipher keystream and error text all differ between builds.

## Macros

Six compile-time macros are expanded by `src/macro-processor.js` as AST
rewrites; they are not runtime library calls and leave no trace in the output.

| macro | form | expansion |
| --- | --- | --- |
| `NUCNUMBERS` | `NUCNUMBERS(expr)` | number literals become exact arithmetic reconstructions; runtime values pass through an identity chain (`x * 4 / 4 * 2 / 2`) so the value is unchanged |
| `NUCSTRING` | `NUCSTRING("...")` | the literal is split into fragments and rebuilt with concatenation |
| `NUCFUNCTIONS` | `NUCFUNCTIONS(function ...)` | the function expression is wrapped in an immediately invoked identity call |
| `NUCVARIABLES` | `NUCVARIABLES(v)` / `NUCVARIABLES(v, new)` | read form evaluates `v` through a helper; write form evaluates to `new`, so `v = NUCVARIABLES(v, new)` assigns |
| `NUCTABLES` | `NUCTABLES({...})` | the table constructor is routed through a helper call, with decoy reads removed |
| `NUCCONTROLFLOW` | `NUCCONTROLFLOW(c)` / `NUCCONTROLFLOW(c, a, b)` | a select-style wrapper that returns `1`/`0`, or `a`/`b`, depending on `c` |

Macros compose with each other and with all normal Lua constructs; a macro name
is treated as a normal identifier when it is not called, and user variables that
merely start with `NUC` are untouched.

## Language support

The full **Lua 5.1** grammar is supported: locals and blocks, all operators and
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

Rejected with a clear message because they do not exist in 5.1: `goto` and
labels, integer division `//`, bitwise operators, `\z` and `\u{}` escapes.
5.2+ attributes such as `local x <const>` produce a normal syntax error.

## Limitations

* **Target is Lua 5.1 only** — the emitted VM uses 5.1 semantics (`unpack`,
  `getfenv`, `__len` on tables not honoured, etc.).
* **Error message positions change.** Protected functions correspond to the
  generated file, so `error(msg)` used with the default level, failed `assert`,
  and runtime errors report positions inside `obfuscated.lua` — and because that
  file is a single line, the reported line is always `1`. Message text itself is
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
npm test                          # corpus suite + sample workflow
npm run test:corpus               # test/cases only
npm run test:sample               # sample.lua only
node test/run-tests.js 31         # one corpus case (substring filter)
```

Both harnesses auto-detect a Lua interpreter (`lua5.1`, `lua5`, `lua`, `luajit`).

**`test/run-tests.js`** runs every file in `test/cases/`:

1. runs the original with the reference interpreter to capture stdout and exit
   status (macro cases get plain-Lua stand-ins for the six macros so the
   reference run is meaningful),
2. obfuscates the source with four different seeds via `obfuscate()`,
3. runs each build in the generated VM and requires **byte-identical stdout and
   the same exit status**,
4. requires that two seeds never produce identical output, that the output is
   not suspiciously small, that it is exactly one line, and that no declared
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
expressions, and the `NUC*` macros). It prints one line per area plus a final
deterministic summary (`sections`, `checks`, `failures`, `fingerprint`) and
exits non-zero if any of its own 300+ checks fail.

The workflow then:

1. runs the sample with the reference interpreter twice and requires identical
   output, a `failures: 0` self report and as many section headers as the
   summary claims,
2. obfuscates the sample once per seed in `SEEDS` and requires every build to
   reproduce the reference stdout, stderr and exit status exactly,
3. loads each build with `loadfile` to prove it is a valid Lua chunk, requires
   every build to be a single line, and requires all builds to differ byte for
   byte,
4. runs the CLI end to end, checks the `[SUCCESS] Output: <absolute path>` line
   and that the file it wrote behaves identically,
5. re-hashes `sample.lua` and fails if the input changed during the run.

Result on Lua 5.1.5:

```
31/31 cases passed        (124 obfuscated runs compared against the reference)
sample: all checks passed (3 builds of 3 seeds)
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
studfuscator.js              CLI + pipeline orchestration
package.json                 npm test / npm run build, no dependencies
sample.lua                   self-checking acceptance program (25 feature areas)
obfuscated.lua               the only file the CLI writes (project root)
src/parser.js                lexer and recursive-descent parser for Lua 5.1
src/minifier.js              token-based minifier with re-lex/AST verification
src/compiler.js              AST -> register bytecode compiler
src/bytecode.js              ISA definition, operand roles, encoding limits
src/instruction-randomizer.js padding, junk operands, opcode/slot/mask plan
src/instruction-sharding.js  shard planning, cutting, keying, prototype permutation
src/control-flow.js          basic blocks and control-flow flattening
src/constant-encryption.js   constant pool encryption and metadata hiding
src/integrity.js             polynomial seal over code, cipher and metadata
src/runtime-checks.js        dispatch/mask validation, probe, depth guard
src/macro-processor.js       AST expansion of the six NUC* macros
src/vm-generator.js          emits the virtual machine and loader
src/utils.js                 deterministic RNG, name generator, helpers
test/run-tests.js            corpus parity test harness
test/run-sample-tests.js     sample.lua acceptance workflow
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
