--[[
  sample.luau -- Studfuscator Luau acceptance program.

  Written in Luau: type annotations, type aliases, exported and generic types,
  union/intersection/optional/table/function types, casts, if-expressions,
  compound assignment, floor division, `continue`, generalized iteration,
  string interpolation, `const` bindings and attributes.

  Studfuscator detects the dialect, translates it to Lua 5.1 and protects the
  result, so this file also runs as plain Lua 5.1 once translated.  Only
  *syntax* is translated: section 13 shows that Roblox API references are kept
  as they are, which is why that code stays inert outside Roblox.

  The output is fully deterministic so the translated program and the
  obfuscated program can be compared line by line.
]]

local sections = 0
local checks = 0
local failures = 0
local fingerprint = 5381

local function fold(n: number): number
  fingerprint = (fingerprint * 33 + math.floor(n)) % 2147483647
  return n
end

local function check(name: string, ok: boolean, detail: string): boolean
  checks += 1
  if ok then
    fold(1)
  else
    failures += 1
    print(`  FAIL {name} ({detail})`)
  end
  return ok
end

local function eq(name: string, got: any, want: any): boolean
  return check(name, got == want, tostring(got) .. ' ~= ' .. tostring(want))
end

local function section(title: string)
  sections += 1
  print(string.format('[%02d] %s', sections, title))
end

-- 1. type annotations
section('type annotations')

local count: number = 41
local label: string = 'answer'
local flag: boolean = true
local nothing: nil = nil
local maybe: number? = nil
local name_or_number: number | string = 'seven'

eq('annotated number', count + 1, 42)
eq('annotated string', #label, 6)
eq('annotated boolean', flag, true)
eq('annotated nil', nothing, nil)
eq('optional type holds nil', maybe, nil)
maybe = 7
eq('optional type holds a value', maybe, 7)
eq('union type value', name_or_number, 'seven')

local function typed(a: number, b: number, c: number?): number
  return a + b + (c or 0)
end
eq('typed parameters', typed(1, 2), 3)
eq('typed optional parameter', typed(1, 2, 3), 6)

-- 2. type aliases, exported types and generics
section('types')

export type Id = number
type Pair = { first: number, second: number }
type NumOrStr = number | string
type Named = { name: string }
type Aged = { age: number }
type Person = Named & Aged
type Callback = (number, string) -> boolean
type Mapping = { [string]: number }
type Numbers = { number }
type Maybe<T> = T?
type Box<T = any> = { value: T }

local pair: Pair = { first = 3, second = 4 }
local person: Person = { name = 'ada', age = 36 }
local callback: Callback = function(n: number, s: string): boolean
  return n > 0 and s == 'ok'
end
local mapping: Mapping = { one = 1, two = 2 }
local numbers: Numbers = { 5, 6, 7 }
local boxed: Box<number> = { value = 9 }
local maybe_named: Maybe<string> = 'present'
local id: Id = 12

eq('table type field', pair.first + pair.second, 7)
eq('intersection type fields', person.name .. tostring(person.age), 'ada36')
eq('function type call', callback(1, 'ok'), true)
eq('function type call false', callback(0, 'ok'), false)
eq('indexer type keys', mapping.one + mapping.two, 3)
eq('array type length', #numbers, 3)
eq('generic alias value', boxed.value, 9)
eq('optional generic alias', maybe_named, 'present')
eq('exported alias value', id, 12)

local function identity<T>(value: T): T
  return value
end
eq('generic function', identity('typed'), 'typed')

-- 3. casts
section('casts')

local raw = 5
local as_number = raw :: number
local as_any = (raw :: any) :: number
local casted_pair = ({ first = 1, second = 2 } :: Pair)
local summed = (as_number :: number) + (as_any :: number) + casted_pair.second

eq('cast keeps value', as_number, 5)
eq('nested cast', summed, 12)
eq('cast in a call', string.upper(('cast' :: string)), 'CAST')
eq('cast of a table literal', casted_pair.first, 1)
eq('cast does not change the type', type(as_number), 'number')

-- 4. compound assignment
section('compound assignment')

local total = 10
total += 5
total -= 3
total *= 2
total /= 2
total %= 7
total ^= 2
eq('arithmetic chain', total, 25)

local text = 'ab'
text ..= 'cd'
text ..= tostring(1)
eq('concat assignment', text, 'abcd1')

local floor_total = 17
floor_total //= 5
eq('floor division assignment', floor_total, 3)

local counter = { value = 0, list = { 1, 2, 3 } }
counter.value += 40
counter.list[1] += 10
eq('field assignment', counter.value, 40)
eq('index assignment', counter.list[1], 11)

local calls = 0
local function next_counter(): { value: number }
  calls += 1
  return counter
end
next_counter().value += 2
eq('target prefix evaluated once', calls, 1)
eq('target prefix result stored', counter.value, 42)

local key_calls = 0
local function key(): string
  key_calls += 1
  return 'value'
end
counter[key()] += 1
eq('index key evaluated once', key_calls, 1)
eq('index key result stored', counter.value, 43)

local eval_order = {}
local function note(tag: string): string
  eval_order[#eval_order + 1] = tag
  return tag
end
local order_table = { a = 1, b = 10 }
order_table[note('key') and 'a' or 'a'] += 2
eq('target is evaluated before the value', table.concat(eval_order, ','), 'key')
eq('compound assignment on a computed key', order_table.a, 3)

-- 5. floor division
section('floor division')

eq('floor division positive', 7 // 2, 3)
eq('floor division negative dividend', -7 // 2, -4)
eq('floor division negative divisor', 7 // -2, -4)
eq('floor division both negative', -7 // -2, 3)
eq('floor division exact', 8 // 2, 4)
eq('floor division literal', 5 // 2 * 2, 4)
eq('floor division precedence', 2 + 10 // 4, 4)
eq('modulo matches floor', -7 % 2, 1)

local dividend = -9
eq('floor division mixed', dividend // 4, -3)

-- 6. if expressions
section('if expressions')

local if_a = if count > 10 then 'big' else 'small'
local if_b = if count > 100 then 'huge' elseif count > 40 then 'large' elseif count > 10 then 'big' else 'small'
local if_c = if flag then nil else 'never'
local if_d = if nothing then 'nil is falsy' else 'else branch'
local if_e = { a = if flag then 1 else 2, b = if not flag then 1 else 2 }

eq('if expression true branch', if_a, 'big')
eq('if expression elseif chain', if_b, 'large')
eq('if expression nil branch', if_c, nil)
eq('if expression else branch', if_d, 'else branch')
eq('if expression in table', if_e.a + if_e.b, 3)

local if_calls = 0
local function touch(tag: string): string
  if_calls += 1
  return tag
end
local lazy = if true then touch('taken') else touch('skipped')
eq('if expression result', lazy, 'taken')
eq('if expression is lazy', if_calls, 1)

local nested_if = if flag then (if count > 10 then 'yes' else 'no') else 'other'
eq('nested if expression', nested_if, 'yes')

local function classify(n: number): string
  return if n < 0 then 'negative' elseif n == 0 then 'zero' else 'positive'
end
eq('if expression in return', classify(0), 'zero')
eq('if expression in return positive', classify(3), 'positive')
eq('if expression as an argument', string.upper(if flag then 'up' else 'down'), 'UP')

-- 7. string interpolation
section('string interpolation')

local who = 'world'
local interp_a = `hello {who}`
local interp_b = `1 + 1 = {1 + 1}`
local interp_c = `flags: {true}/{false}/{nil}`
local interp_d = `percent 100% and {#who} chars`
local interp_e = `{interp_a} again`
local interp_f = `{if flag then 'on' else 'off'}`
local interp_g = `a
b`
local interp_h = `nested {`deep {who}`} end`

eq('interpolation basic', interp_a, 'hello world')
eq('interpolation expression', interp_b, '1 + 1 = 2')
eq('interpolation literals', interp_c, 'flags: true/false/nil')
eq('interpolation percent', interp_d, 'percent 100% and 5 chars')
eq('interpolation of an interpolation', interp_e, 'hello world again')
eq('interpolation of an if expression', interp_f, 'on')
eq('interpolation newline', #interp_g, 3)
eq('nested interpolation', interp_h, 'nested deep world end')

local interp_i = `{1.5} {2} {-3} {''}`
eq('interpolation numbers', interp_i, '1.5 2 -3 ')

-- 8. continue
section('continue')

local odds = {}
for i = 1, 10 do
  if i % 2 == 0 then
    continue
  end
  odds[#odds + 1] = i
end
eq('continue in numeric for', #odds, 5)
eq('continue keeps order', odds[5], 9)

local skipped = 0
local kept = 0
local values = { 1, 2, 3, 4, 5, 6 }
for _, v in values do
  if v == 4 then
    continue
  end
  kept += 1
  if v == 3 then
    continue
  end
  skipped += 1
end
eq('continue with later statements', kept, 5)
eq('continue jumps over the rest', skipped, 4)

local while_hits = 0
local n = 0
while n < 6 do
  n += 1
  if n % 3 == 0 then
    continue
  end
  while_hits += 1
end
eq('continue in while', while_hits, 4)
eq('continue does not skip the condition', n, 6)

local repeat_hits = 0
local r = 0
repeat
  r += 1
  if r % 2 == 0 then
    continue
  end
  repeat_hits += 1
until r >= 5
eq('continue in repeat', repeat_hits, 3)
eq('continue keeps the until test', r, 5)

local break_after_continue = 0
for i = 1, 100 do
  if i < 3 then
    continue
  end
  if i > 5 then
    break
  end
  break_after_continue += i
end
eq('break after continue', break_after_continue, 3 + 4 + 5)

local nested_continue = 0
for i = 1, 3 do
  for j = 1, 3 do
    if j == 2 then
      continue
    end
    nested_continue += 1
  end
end
eq('continue in a nested loop', nested_continue, 6)

do
  local collected = 0
  for i = 1, 4 do
    do
      if i == 2 then
        continue
      end
    end
    collected += i
  end
  eq('continue inside a do block', collected, 8)
end

-- 9. generalized iteration
section('generalized iteration')

local table_sum = 0
for _, v in { 1, 2, 3, 4 } do
  table_sum += v
end
eq('iterate a table literal', table_sum, 10)

local named = { a = 1, b = 2, c = 3 }
local named_sum = 0
local named_keys = 0
for k, v in named do
  named_sum += v
  named_keys += 1
end
eq('iterate a table value', named_sum, 6)
eq('iterate a table key count', named_keys, 3)

local single = 0
for k in { 10, 20, 30 } do
  single += k
end
eq('single variable binds the key', single, 6)

local arrow = {}
for k, v in { x = 1, y = 2 } do
  arrow[#arrow + 1] = k .. '=' .. tostring(v)
end
table.sort(arrow)
eq('generalized iteration yields keys', table.concat(arrow, ','), 'x=1,y=2')

local custom_iter = 0
local custom = setmetatable({}, {
  __iter = function(self: any)
    local i = 0
    return function(): number
      i += 1
      return i
    end
  end,
})
for value in custom do
  custom_iter += value
  if value >= 4 then
    break
  end
end
eq('__iter metamethod', custom_iter, 10)

local pairs_sum = 0
for _, v in pairs({ 1, 2, 3 }) do
  pairs_sum += v
end
eq('classic pairs protocol', pairs_sum, 6)

local ipairs_sum = 0
for _, v in ipairs({ 4, 5, 6 }) do
  ipairs_sum += v
end
eq('classic ipairs protocol', ipairs_sum, 15)

local explicit_sum = 0
for _, v in next, { 1, 2, 3 } do
  explicit_sum += v
end
eq('explicit iterator triple', explicit_sum, 6)

-- 10. functions, varargs and closures
section('functions')

local function sum_all(...: number): number
  local total = 0
  for i = 1, select('#', ...) do
    total += (select(i, ...) :: number)
  end
  return total
end
eq('vararg sum', sum_all(1, 2, 3, 4), 10)
eq('vararg count', select('#', sum_all()), 1)
eq('vararg passthrough', sum_all(1, sum_all(2, 3)), 6)

local function multi(): (number, string)
  return 7, 'seven'
end
local m_value, m_text = multi()
eq('multiple returns', m_value, 7)
eq('multiple returns second', m_text, 'seven')

local function fib(n: number): number
  if n < 2 then
    return n
  end
  return fib(n - 1) + fib(n - 2)
end
eq('recursion', fib(10), 55)

local function make_counter(start: number): () -> number
  local value = start
  return function(): number
    value += 1
    return value
  end
end
local counter_a = make_counter(0)
local counter_b = make_counter(100)
counter_a()
counter_a()
counter_b()
eq('closures keep separate state', counter_a(), 3)
eq('closures keep separate state again', counter_b(), 102)

local Point = {}
Point.__index = Point
type Pointish = { x: number, y: number }

function Point.new(x: number, y: number): Pointish
  return setmetatable({ x = x, y = y }, Point)
end

function Point:shift(dx: number, dy: number): Pointish
  self.x += dx
  self.y += dy
  return self
end

local moved = Point.new(1, 2):shift(3, 4)
eq('typed method', moved.x, 4)
eq('typed method second field', moved.y, 6)

-- 11. tables
section('tables')

local nested: { a: { b: { c: number } } } = { a = { b = { c = 42 } } }
eq('typed nested table', nested.a.b.c, 42)

local array: { string } = { 'x', 'y', 'z' }
eq('typed array length', #array, 3)
eq('typed array value', array[2], 'y')

local mixed = { 1, 2, three = 3, ['four'] = 4 }
eq('mixed table array part', mixed[1] + mixed[2], 3)
eq('mixed table hash part', mixed.three + mixed.four, 7)

local built = {}
for i = 1, 4 do
  built[#built + 1] = i * i
end
eq('built table length', #built, 4)
eq('built table sum', built[1] + built[2] + built[3] + built[4], 30)

-- 12. const bindings and attributes
section('attributes')

const limit: number = 10
local const_sum = 0
for i = 1, limit do
  const_sum += i
end
eq('const binding', const_sum, 55)

@native
local function native_add(a: number, b: number): number
  return a + b
end
eq('@native function', native_add(20, 22), 42)

@checked
local function checked_mul(a: number, b: number): number
  return a * b
end
eq('@checked function', checked_mul(6, 7), 42)

@deprecated('use native_add instead')
local function old_add(a: number, b: number): number
  return a + b
end
eq('@deprecated function', old_add(40, 2), 42)

local function both(a: number, b: number): number
  return a + b
end
eq('unattributed function', both(1, 2), 3)

-- 13. runtime surface: syntax is translated, runtime is not
section('runtime surface')

-- These references are deliberately kept as written: `game`, `workspace`,
-- `Instance` and `task` are Roblox globals, and translating them to some Lua
-- 5.1 equivalent would silently change the program.  On a plain Lua 5.1
-- interpreter they are simply nil, so the branch below never runs.
local roblox_hits = 0
if type(game) == 'userdata' then
  roblox_hits += 1
  local Players = game:GetService('Players')
  local part = Instance.new('Part')
  task.wait(0)
  workspace.Gravity = 196.2
  roblox_hits += #Players:GetPlayers() + (part and 1 or 0)
end
eq('roblox api references are preserved, not emulated', roblox_hits, 0)
eq('roblox globals are globals', game, nil)

local function describe_runtime(): string
  return if type(game) == 'userdata' then 'roblox' else 'plain lua'
end
eq('runtime detected at run time', describe_runtime(), 'plain lua')

-- 14. summary
section('summary')

print(string.format('sections: %d, checks: %d, failures: %d', sections, checks, failures))
print(string.format('fingerprint: %d', fingerprint))
print(string.format('version: %s', _VERSION))
print(string.format('result: %s', failures == 0 and 'PASS' or 'FAIL'))