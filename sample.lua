--[[
  sample.lua -- Studfuscator acceptance program.

  A single, plain Lua 5.1 program that exercises the lexer, the parser, the
  minifier, the bytecode compiler, every protection pass and the generated
  virtual machine: locals, globals, every literal type, all operators, every
  loop and branch form, closures, recursion, varargs, multiple returns,
  metatables and metamethods, coroutines, error handling, the string and math
  libraries, deep expressions, large constant pools and all six STUD* macros.

  The output is fully deterministic so `lua5.1 sample.lua` and
  `lua5.1 obfuscated.lua` can be compared line by line.
]]

local sections = 0
local checks = 0
local failures = 0
local fingerprint = 5381

local function fold(n)
  fingerprint = (fingerprint * 33 + math.floor(n)) % 2147483647
  return n
end

local function check(name, ok, detail)
  checks = checks + 1
  if ok then
    fold(1)
  else
    failures = failures + 1
    print(string.format('  FAIL %s (%s)', name, tostring(detail)))
  end
  return ok
end

local function eq(name, got, want)
  return check(name, got == want, tostring(got) .. ' ~= ' .. tostring(want))
end

local function section(title)
  sections = sections + 1
  print(string.format('[%02d] %s', sections, title))
end

-- Strip a "file:line: " prefix so messages can be compared between builds.
local function strip(msg)
  return (tostring(msg):gsub('^.-:%d+: ', ''))
end

-- 1. local and global variables
section('variables')

local a, b, c = 1, 2, 3
eq('local init', a + b + c, 6)

local x
eq('declared without value', x, nil)

local p, q = 10
eq('short list pads with nil', q, nil)

p, q = q, p
eq('swap', p == nil and q == 10, true)

glob_shadow = 'global'
do
  local glob_shadow = 'local'
  eq('local shadows global', glob_shadow, 'local')
end
eq('global unchanged', glob_shadow, 'global')
_G.glob_second = 'via _G'
eq('_G write', glob_second, 'via _G')

local nested_local = 0
do
  local level1 = 1
  do
    local level2 = 2
    do
      local level3 = 3
      nested_local = level1 + level2 + level3
    end
  end
end
eq('nested scopes', nested_local, 6)

local multi_a, multi_b, multi_c = (function()
  return 7, 8, 9
end)()
eq('multiple assignment from call', multi_a + multi_b + multi_c, 24)

-- 2. numbers, strings, booleans and nil
section('literals')

eq('integer literal', 42, 42)
eq('float literal', 4.5, 9 / 2)
eq('hex literal', 0xff, 255)
eq('hex float', 0x1p4, 16)
eq('exponent literal', 2e3, 2000)

eq('single quoted', 'single', "single")
eq('double quoted', "double", 'double')
eq('escapes', "\65\66\67", 'ABC')
eq('escape newline', #"a\
b", 3)
eq('tab and quote', #"\t\"", 2)
eq('empty string', #'', 0)

eq('true', true == true, true)
eq('false ~= nil', false == nil, false)
eq('nil is itself', nil == nil, true)
eq('boolean tostring', tostring(false), 'false')
eq('nil tostring', tostring(nil), 'nil')

eq('number tostring', tostring(1234567890), '1234567890')
eq('float tostring', tostring(0.5), '0.5')
eq('string tonumber', tonumber(' 42 '), 42)
eq('tonumber hex', tonumber('0x10'), 16)
eq('tonumber failure', tonumber('abc'), nil)
eq('floor of string', math.floor('3.7'), 3)

-- 3. arithmetic
section('arithmetic')

eq('addition', 17 + 25, 42)
eq('subtraction', 17 - 25, -8)
eq('multiplication', 6 * 7, 42)
eq('division', 84 / 2, 42)
eq('modulo positive', 43 % 10, 3)
eq('modulo negative operand', -7 % 3, 2)
eq('power', 2 ^ 10, 1024)
eq('power right associative', 2 ^ 3 ^ 2, 512)
eq('unary minus', -(-5), 5)
eq('mixed precedence', 2 + 3 * 4 - 6 / 3, 12)
eq('parentheses', (2 + 3) * (4 - 6) / 2, -5)

eq('integer overflow to float', 2 ^ 60 > 1e18, true)
eq('infinity', 1 / 0, math.huge)
eq('negative infinity', -1 / 0, -math.huge)
eq('nan is not equal to itself', 0 / 0 ~= 0 / 0, true)
eq('modf integral part', (math.modf(3.75)), 3)
eq('sqrt', math.sqrt(144), 12)
eq('pow', math.pow(2, 5), 32)
eq('fmod sign', math.fmod(-7, 3), -1)
eq('ceil', math.ceil(1.2), 2)
eq('round trip', math.floor(3.99) + math.ceil(0.01), 4)

-- 4. string concatenation
section('concatenation')

eq('concat two', 'foo' .. 'bar', 'foobar')
eq('concat numbers', 1 .. 2, '12')
eq('concat mixed', 'n=' .. 42 .. '!', 'n=42!')
eq('concat right associative', 'a' .. 'b' .. 'c' .. 'd', 'abcd')
eq('concat with escape', 'tab\t' .. '\n', 'tab\t\n')
eq('concat length', #('x' .. 'y' .. 'z'), 3)
eq('repeat', string.rep('ab', 3), 'ababab')
local joined = ''
for i = 1, 5 do joined = joined .. (i > 1 and ' ' or '') .. '-' end
eq('manual join', joined, '- - - - -')

-- 5. nested if / elseif / else
section('conditionals')

local function classify(n)
  if n < 0 then
    if n < -100 then
      return 'very negative'
    elseif n < -10 then
      return 'negative'
    else
      return 'small negative'
    end
  elseif n == 0 then
    if 1 / n > 0 then
      return 'positive zero'
    else
      return 'negative zero'
    end
  elseif n < 10 then
    if n % 2 == 0 then
      return 'small even'
    else
      return 'small odd'
    end
  else
    if n > 1000 then
      return 'huge'
    elseif n > 100 then
      return 'big'
    end
    return 'medium'
  end
end

eq('classify very negative', classify(-500), 'very negative')
eq('classify negative', classify(-50), 'negative')
eq('classify small negative', classify(-5), 'small negative')
eq('classify zero', classify(0), 'positive zero')
eq('classify small odd', classify(7), 'small odd')
eq('classify big', classify(500), 'big')
eq('classify huge', classify(5000), 'huge')

local truthy = 0
for _, v in ipairs({0, '', false, nil}) do
  if v then truthy = truthy + 1 end
end
eq('only false/nil are falsy', truthy, 2)

-- 6. numeric for loops
section('numeric loops')

local sum = 0
for i = 1, 10 do sum = sum + i end
eq('numeric for inclusive', sum, 55)

sum = 0
for i = 1, 10, 2 do sum = sum + i end
eq('numeric for step 2', sum, 25)

sum = 0
for i = 10, 1, -1 do sum = sum + i end
eq('numeric for descending', sum, 55)

sum = 0
for i = 1, 0 do sum = sum + 1 end

local iterations = 0
for i = 1.5, 3.5, 0.5 do iterations = iterations + 1 end

local body_ran = 0
for i = 1, 3 do
  for j = 1, 3 do
    for k = 1, 3 do
      if i + j + k == 6 then body_ran = body_ran + 1 end
    end
  end
end
eq('triple nested loops', body_ran, 7)

local captured = {}
for i = 1, 3 do
  captured[i] = function() return i end
end
eq('loop variable closure 1', captured[1](), 1)
eq('loop variable closure 3', captured[3](), 3)

-- 7. generic for loops
section('generic loops')

local list = {'a', 'b', 'c', 'd'}
local collected = ''
for i, v in ipairs(list) do collected = collected .. i .. v end
eq('ipairs order', collected, '1a2b3c4d')

local gsum = 0
for _, v in ipairs({1, 2, 3, 4, 5}) do gsum = gsum + v end
eq('ipairs sum', gsum, 15)

local function range_loop(from, to)
  local i = from - 1
  return function()
    i = i + 1
    if i <= to then return i end
  end
end
local acc = {}
for v in range_loop(1, 4) do acc[#acc + 1] = v * v end
eq('custom stateless iterator', table.concat(acc, ','), '1,4,9,16')

local function stateless(state, control)
  control = control + 1
  if control <= state then return control, control * 10 end
end
local product_sum = 0
for a, b in stateless, 4, 0 do product_sum = product_sum + a * b end
eq('stateless iterator protocol', product_sum, 300)

local sorted_keys = {}
for k in pairs({alpha = 1, beta = 2, gamma = 3, delta = 4}) do
  sorted_keys[#sorted_keys + 1] = k
end
table.sort(sorted_keys)
eq('pairs then sort', table.concat(sorted_keys, '|'), 'alpha|beta|delta|gamma')

local hit = nil
for k, v in pairs({only = 'one'}) do hit = k .. v end

-- 8. while loops
section('while loops')

local n = 1
local steps = 0
while n < 1000 do
  n = n * 2
  steps = steps + 1
end
eq('while doubling', n, 1024)
eq('while step count', steps, 10)

local guard = 0
while false do guard = guard + 1 end

local countdown = 5
local order = {}
while countdown > 0 do
  order[#order + 1] = countdown
  countdown = countdown - 1
end
eq('while countdown', table.concat(order, ''), '54321')

local outer, inner_total = 0, 0
while outer < 4 do
  local j = 0
  while j < 3 do
    inner_total = inner_total + 1
    j = j + 1
  end
  outer = outer + 1
end

local skip_total = 0
local i = 0
while i < 10 do
  i = i + 1
  if i % 3 ~= 0 then
    skip_total = skip_total + i
  end
end
eq('while with branch', skip_total, 37)

-- 9. repeat / until
section('repeat loops')

local r = 0
repeat
  r = r + 1
until r >= 5
eq('repeat until', r, 5)

local body = 0
repeat
  body = body + 1
until true
eq('repeat runs at least once', body, 1)

local total = 0
repeat
  total = total + 2
  if total == 6 then break end
until total > 100
eq('repeat with break', total, 6)

-- The until expression sees locals declared in the body.
local seen
repeat
  local limit = 3
  seen = limit * 2
until seen == 6
eq('until sees body locals', seen, 6)

local nested_repeat = 0
repeat
  local a2 = 0
  repeat
    a2 = a2 + 1
    nested_repeat = nested_repeat + 1
  until a2 == 2
until nested_repeat > 3

-- 10. nested functions and recursion
section('functions')

local function fact(n)
  if n <= 1 then return 1 end
  return n * fact(n - 1)
end
eq('recursive factorial', fact(10), 3628800)

local function fib(n)
  if n < 2 then return n end
  return fib(n - 1) + fib(n - 2)
end
eq('recursive fibonacci', fib(18), 2584)

local function ackermann(m, n)
  if m == 0 then return n + 1 end
  if n == 0 then return ackermann(m - 1, 1) end
  return ackermann(m - 1, ackermann(m, n - 1))
end
eq('ackermann', ackermann(2, 3), 9)

local outer_fn = function(v)
  local function middle(w)
    local function inner(u)
      return u * 3
    end
    return inner(w) + 1
  end
  return middle(v) * 2
end
eq('three level nesting', outer_fn(5), 32)

local mutual_even, mutual_odd
function mutual_even(n)
  if n == 0 then return true end
  return mutual_odd(n - 1)
end
function mutual_odd(n)
  if n == 0 then return false end
  return mutual_even(n - 1)
end
eq('mutual recursion even', mutual_even(10), true)

local tail
tail = function(n, acc)
  acc = acc or 0
  if n == 0 then return acc end
  return tail(n - 1, acc + n)
end
eq('tail recursion', tail(100), 5050)

local deep = 0
local function depth(n)
  if n == 0 then return 0 end
  deep = deep + 1
  return 1 + depth(n - 1)
end
eq('recursion depth 50', depth(50), 50)

local method_obj = {value = 11}
function method_obj:double()
  return self.value * 2
end
function method_obj.triple(other)
  return other.value * 3
end
eq('method with self', method_obj:double(), 22)
eq('dot method with explicit self', method_obj.triple(method_obj), 33)

-- 11. closures and upvalues
section('closures')

local function counter()
  local n2 = 0
  return function()
    n2 = n2 + 1
    return n2
  end
end
local c1 = counter()
eq('closure first call', c1(), 1)
eq('closure second call', c1(), 2)
local c2 = counter()
eq('independent closure', c2(), 1)

local function make_pair()
  local shared = 0
  return function() shared = shared + 1 return shared end,
         function() return shared end
end
local bump, read = make_pair()
bump()
bump()
eq('two closures share an upvalue', read(), 2)

local outer_up = 5
local function touch()
  outer_up = outer_up + 1
end
touch()
touch()
eq('upvalue from enclosing scope', outer_up, 7)

local function level_a()
  local va = 1
  return function()
    local vb = 2
    return function()
      return va + vb
    end
  end
end
eq('three level upvalue chain', level_a()()(), 3)

local accumulators = {}
for i = 1, 4 do
  accumulators[i] = (function(k)
    return function() return k * 100 end
  end)(i)
end
eq('closure factory loop', accumulators[1]() + accumulators[4](), 500)

local function shared_counter()
  local total2 = 0
  local function add(v) total2 = total2 + v end
  local function get() return total2 end
  return add, get
end
local add, get_total = shared_counter()
add(3)
add(4)
eq('upvalue mutation via helper', get_total(), 7)

-- 12. varargs and multiple returns
section('varargs')

local function count_args(...)
  return select('#', ...)
end
eq('select count', count_args(1, 2, 3), 3)
eq('select count zero', count_args(), 0)
eq('select count with nils', count_args(nil, nil), 2)

local function pick(...)
  return (select(2, ...))
end
eq('select nth', pick('a', 'b', 'c'), 'b')

local function sum_all(...)
  local t = 0
  for i = 1, select('#', ...) do
    t = t + (select(i, ...) or 0)
  end
  return t
end
eq('sum varargs', sum_all(1, 2, 3, 4, 5), 15)
eq('sum varargs with nil', sum_all(1, nil, 3), 4)

local function pack(...)
  return {...}, select('#', ...)
end
local packed, packed_n = pack('x', 'y', 'z')
eq('pack length', #packed, 3)

local function forward(...)
  return count_args(...)
end
eq('vararg forwarding', forward(1, 2, 3, 4, 5, 6, 7), 7)

local function first_only(...)
  local f = ...
  return f
end
eq('first vararg', first_only(9, 8, 7), 9)

local function multi()
  return 1, 2, 3
end
local m1, m2, m3 = multi()
eq('multiple returns 3', m1 + m2 + m3, 6)
eq('multiple returns in call', select('#', multi()), 3)

local function pass_through()
  return multi()
end
eq('return forwards all', select('#', pass_through()), 3)

local mid = {multi(), 'tail'}
local tail_multi = {multi()}

local function optional(v)
  if v == nil then return 'default', true end
  return v, false
end
local val, used_default = optional(nil)
eq('optional arg default', val, 'default')
eq('optional arg flag', used_default, true)

local function nil_tail()
  return 'x', nil
end
eq('trailing nil preserved', select('#', nil_tail()), 2)

-- 13. tables and nested tables
section('tables')

local array = {10, 20, 30, 40}
eq('array length', #array, 4)
eq('array index', array[1] + array[4], 50)
array[5] = 50
array[5] = nil
eq('shrink by nil', #array, 4)

local mixed = {1, 2, name = 'mix', [100] = 'far'}
eq('array part length', #mixed, 2)
eq('hash part read', mixed.name, 'mix')
eq('explicit index', mixed[100], 'far')

local nested = {a = {b = {c = {d = 'deep'}}}}
eq('nested table read', nested.a.b.c.d, 'deep')
nested.a.b.c.d = 'changed'
eq('nested table write', nested.a.b.c.d, 'changed')

local matrix = {}
for i = 1, 3 do
  matrix[i] = {}
  for j = 1, 3 do matrix[i][j] = i * j end
end
eq('matrix cell', matrix[2][3], 6)
local trace = 0
for i = 1, 3 do trace = trace + matrix[i][i] end

local same1, same2 = {x = 1}, {x = 1}
eq('tables compared by reference', same1 == same2, false)
eq('table identity', same1 == same1, true)

local copy = {}
for k, v in pairs(mixed) do copy[k] = v end
eq('shallow copy value', copy.name, 'mix')

local t_with_nil = {1, 2, nil, 4}
eq('hole truncates length', #t_with_nil, 4)
eq('explicit count', select('#', 1, 2, nil, 4), 4)

local keyed = {}
keyed[true] = 'bool key'
keyed[1.5] = 'float key'
eq('boolean key', keyed[true], 'bool key')
eq('float key', keyed[1.5], 'float key')

-- 14. table library: insert, remove, sort, concat
section('table library')

local stack = {}
table.insert(stack, 'a')
table.insert(stack, 'b')
table.insert(stack, 'c')
eq('insert appends', table.concat(stack), 'abc')
table.insert(stack, 1, 'first')
eq('insert at position', table.concat(stack, ','), 'first,a,b,c')
eq('remove returns element', table.remove(stack), 'c')
eq('remove at position', table.remove(stack, 2), 'a')
eq('after removes', table.concat(stack, ','), 'first,b')
table.remove(stack, 1)
eq('remove head', table.concat(stack), 'b')

local words = {'pear', 'apple', 'fig', 'banana'}
table.sort(words)
eq('sort alphabetical', table.concat(words, ' '), 'apple banana fig pear')
table.sort(words, function(l, r) return #l < #r end)
eq('sort by length', table.concat(words, ' '), 'fig pear apple banana')
table.sort(words, function(l, r) return #l > #r end)
eq('sort descending', words[1], 'banana')

local numbers = {5, 3, 9, 1, 7}
table.sort(numbers, function(l, r) return l > r end)
eq('numeric descending head', numbers[1], 9)

eq('concat with separator', table.concat({'a', 'b', 'c'}, '-'), 'a-b-c')
eq('concat range', table.concat({'a', 'b', 'c', 'd'}, '+', 2, 3), 'b+c')
eq('concat numbers', table.concat({1, 2, 3}), '123')

eq('unpack', unpack({7, 8, 9}), 7)
eq('unpack with range', select('#', unpack({1, 2, 3, 4}, 2, 4)), 3)

local max_index, max_value = 0, -math.huge
for i, v in ipairs({3, 9, 4, 9, 1}) do
  if v > max_value then max_index, max_value = i, v end
end
eq('manual max scan', max_index, 2)

-- 15. metatables and metamethods
section('metatables')

local proxy = setmetatable({}, {__index = function(_, k) return 'default:' .. k end})
eq('__index function', proxy.missing, 'default:missing')
eq('__index for existing nil', proxy.other, 'default:other')

local base = {greet = function() return 'hello from base' end}
local derived = setmetatable({}, {__index = base})
eq('__index table chain', derived.greet(), 'hello from base')

local log = {}
local watched = setmetatable({}, {
  __index = {known = 'known value'},
  __newindex = function(t, k, v)
    log[#log + 1] = tostring(k)
    rawset(t, k, v)
  end,
})
eq('__index fallback', watched.known, 'known value')
watched.fresh = 1
eq('__newindex invoked', log[1], 'fresh')
eq('__newindex stored', rawget(watched, 'fresh'), 1)

local vec = {}
vec.__index = vec
vec.__add = function(l, r) return setmetatable({x = l.x + r.x, y = l.y + r.y}, vec) end
vec.__sub = function(l, r) return setmetatable({x = l.x - r.x, y = l.y - r.y}, vec) end
vec.__mul = function(l, k) return setmetatable({x = l.x * k, y = l.y * k}, vec) end
vec.__eq = function(l, r) return l.x == r.x and l.y == r.y end
vec.__lt = function(l, r) return l.x * l.x + l.y * l.y < r.x * r.x + r.y * r.y end
vec.__le = function(l, r) return not (r < l) end
vec.__tostring = function(v) return string.format('(%g,%g)', v.x, v.y) end
vec.__call = function(v, scale) return v.x * scale + v.y * scale end
vec.__unm = function(v) return setmetatable({x = -v.x, y = -v.y}, vec) end
vec.__len = function() return 99 end
vec.new = function(x, y) return setmetatable({x = x, y = y}, vec) end

local v1, v2 = vec.new(1, 2), vec.new(3, 4)
eq('__add', tostring(v1 + v2), '(4,6)')
eq('__sub', tostring(v2 - v1), '(2,2)')
eq('__mul', tostring(v1 * 3), '(3,6)')
eq('__unm', tostring(-v1), '(-1,-2)')
eq('__eq', v1 == vec.new(1, 2), true)
eq('__lt', v1 < v2, true)
eq('__le', v1 <= vec.new(1, 2), true)
eq('__tostring', tostring(v1), '(1,2)')
eq('__call', v1(10), 30)
eq('__len is ignored for tables in 5.1', #v1, 0)

local concat_meta = setmetatable({tag = 'T'}, {__concat = function(l, r)
  local lt = type(l) == 'table' and l.tag or tostring(l)
  local rt = type(r) == 'table' and r.tag or tostring(r)
  return lt .. '|' .. rt
end})
eq('__concat right', 'pre' .. concat_meta, 'pre|T')

local inheritance = setmetatable({}, {__index = {parent = 'P'}})
local child = setmetatable({}, {__index = inheritance})
eq('two level inheritance', child.parent, 'P')
eq('getmetatable', getmetatable(concat_meta).__concat ~= nil, true)

-- 16. string escaping and long strings
section('strings')

eq('decimal escape', "\65\66\67", 'ABC')
eq('escaped quote', "it's \"here\"", "it's \"here\"")
eq('escaped newline is a newline', ("x\
y"):byte(2), 10)
eq('unknown escape keeps letter in 5.1', #"\q", 1)
eq('tab escape', ("\t"):byte(1), 9)

local long = [[raw \n not escaped]]
eq('long string literal', long, 'raw \\n not escaped')
eq('long string length', #[[12345]], 5)
eq('long bracket level 1', [==[contains ]] inside]==], 'contains ]] inside')
eq('long string skips leading newline', ([[
line]]), 'line')
eq('long string keeps inner newline', ([[a
b]]):byte(2), 10)
eq('long string last byte', ([[
x]]):byte(1), 120)
eq('nested long comment survives', (function() --[[ c ]] return 'after comment' end)(), 'after comment')
eq('comment with long bracket', (function() --[==[ ]] ]==] return 'ok' end)(), 'ok')

eq('byte', string.byte('A'), 65)
eq('char', string.char(72, 105), 'Hi')
eq('sub from', string.sub('abcdef', 3), 'cdef')
eq('sub range', string.sub('abcdef', 2, 4), 'bcd')
eq('sub negative', string.sub('abcdef', -3), 'def')

-- 17. string library
section('string library')

eq('upper', string.upper('mixed Case'), 'MIXED CASE')
eq('lower', string.lower('Mixed CASE'), 'mixed case')
eq('len', string.len('hello'), 5)
eq('reverse', string.reverse('abcdef'), 'fedcba')
eq('rep', string.rep('xy', 4), 'xyxyxyxy')
eq('find plain', string.find('hello world', 'world'), 7)
eq('find returns ends', select(2, string.find('hello world', 'o', 1)), 5)
eq('find pattern digits', string.find('abc123', '%d+'), 4)
eq('match captures', string.match('key=value', '(%w+)=(%w+)'), 'key')
eq('match second capture', (select(2, string.match('key=value', '(%w+)=(%w+)'))), 'value')
eq('gsub count', select(2, string.gsub('aaa', 'a', 'b')), 3)
eq('gsub function', string.gsub('a1b2', '%d', function(d) return '[' .. d .. ']' end), 'a[1]b[2]')
eq('gsub table', string.gsub('$name', '%$(%w+)', {name = 'lua'}), 'lua')
eq('gsub balanced', string.gsub('(nested)', '%b()', 'B'), 'B')
eq('format string and number', string.format('%s=%d', 'n', 42), 'n=42')
eq('format float precision', string.format('%.3f', 1 / 3), '0.333')
eq('format hex', string.format('%x', 255), 'ff')
eq('format quoted', string.format('%q', 'a"b'), '"a\\"b"')

local found = {}
for word in string.gmatch('one two three', '%a+') do found[#found + 1] = word end
eq('gmatch words', table.concat(found, '/'), 'one/two/three')
local pairs_found = {}
for k, v in string.gmatch('a=1,b=2', '(%w+)=(%w+)') do pairs_found[#pairs_found + 1] = k .. v end
eq('gmatch pairs', table.concat(pairs_found, ','), 'a1,b2')
eq('gsub escaped class', string.gsub('a.b.c', '%.', '/'), 'a/b/c')
eq('format padded', string.format('[%5d]', 42), '[   42]')
eq('format with multiple', string.format('%s-%d-%.1f', 'x', 2, 3.25), 'x-2-3.2')

-- 18. coroutines
section('coroutines')

local co = coroutine.create(function(seed)
  local acc = seed
  for i = 1, 3 do
    acc = acc + coroutine.yield(acc * 2)
  end
  return acc
end)
eq('coroutine status start', coroutine.status(co), 'suspended')
local ok1, v_1 = coroutine.resume(co, 5)
eq('resume ok', ok1, true)
eq('first yield', v_1, 10)
local _, v_2 = coroutine.resume(co, 1)
eq('second yield', v_2, 12)
local _, v_3 = coroutine.resume(co, 2)
eq('third yield', v_3, 16)
local done_ok, final = coroutine.resume(co, 3)
eq('final return', final, 11)
eq('terminal status', coroutine.status(co), 'dead')
eq('resume dead coroutine', (coroutine.resume(co)), false)

local gen = coroutine.wrap(function()
  for i = 1, 4 do coroutine.yield(i * i) end
end)
eq('wrap first', gen(), 1)
eq('wrap second', gen(), 4)
eq('wrap third', gen(), 9)
eq('wrap fourth', gen(), 16)

local producer = coroutine.wrap(function()
  local i = 0
  while true do
    i = i + 1
    coroutine.yield('item' .. i)
  end
end)
eq('infinite producer', producer() .. producer(), 'item1item2')

local running = coroutine.create(function()
  return coroutine.status(coroutine.running()) == 'running'
end)

local yielded_multi = coroutine.wrap(function()
  coroutine.yield(1, 2, 3)
end)
local ym2 = coroutine.wrap(function() coroutine.yield(1, 2, 3) end)
eq('yield preserves order', (select(3, ym2())), 3)

-- 19. pcall / xpcall / error
section('errors')

local ok_s, msg_s = pcall(function() error('boom') end)
eq('pcall failure flag', ok_s, false)
eq('pcall message stripped', strip(msg_s), 'boom')
eq('pcall success', pcall(function() return 'fine' end), true)
eq('pcall returns values', (select(2, pcall(function() return 1, 2 end))), 1)

local err_table = {code = 42, why = 'custom'}
local ok_t, msg_t = pcall(function() error(err_table) end)
eq('error with table flag', ok_t, false)
eq('error table identity', msg_t == err_table, true)
eq('error table field', msg_t.code, 42)

eq('error level zero', strip(select(2, pcall(function() error('raw', 0) end))), 'raw')
eq('runtime error caught', pcall(function() local t = nil return t.field end), false)
eq('arithmetic error caught', pcall(function() return {} + 1 end), false)
eq('call nil caught', pcall(function() local f = nil return f() end), false)
eq('error message mentions attempt', strip(select(2, pcall(function() return nil + 1 end))):find('attempt', 1, true) ~= nil, true)

local ok_h, handled = xpcall(function() error('traced') end, function(m) return 'handled:' .. strip(m) end)
eq('xpcall status', ok_h, false)
eq('xpcall message', handled, 'handled:traced')
local ok_x, m_x = xpcall(function() error('with trace') end, function(m) return type(debug.traceback(m)) end)
eq('xpcall traceback type', m_x, 'string')

local cleanup = {}
local ok_c = pcall(function()
  local guard = setmetatable({}, {__gc = function() cleanup[#cleanup + 1] = 'collected' end})
  guard = nil
  collectgarbage()
  error('after gc')
end)
eq('pcall after collectgarbage', ok_c, false)

local ok_a = pcall(function() assert(false, 'assert message') end)
eq('assert failure', ok_a, false)
eq('assert message', strip(select(2, pcall(function() assert(false, 'msg!') end))), 'msg!')
eq('assert success passes value', (select(2, pcall(function() return assert(7, 'unused') end))), 7)

local nested_ok = pcall(function() return pcall(function() error('inner') end) end)
eq('nested pcall', nested_ok, true)

-- 20. logical operators and comparisons
section('logic')

eq('and returns last', (1 and 2), 2)
eq('or returns first truthy', (nil or false or 'x'), 'x')
eq('and short circuit value', (false and error('not evaluated')), false)
eq('or short circuit', (true or error('not evaluated')), true)
eq('mixed and/or', ((nil and 1) or (false and 2) or 3), 3)
eq('not', not nil, true)
eq('not zero is false', not 0, false)
eq('double not', not not '', true)

local effects = {}
local function note(v, tag) effects[#effects + 1] = tag return v end
local _ = note(true, 'a') and note(false, 'b') and note(true, 'c')
eq('short circuit side effects', table.concat(effects, ','), 'a,b')

eq('equal numbers', 1 == 1.0, true)
eq('unequal strings', 'a' ~= 'b', true)
eq('less than', 3 < 4, true)
eq('less or equal', 4 <= 4, true)
eq('greater or equal', 4 >= 4, true)
eq('string comparison', 'abc' < 'abd', true)
eq('string prefix shorter', 'ab' < 'abc', true)
eq('mixed compare error', pcall(function() return 1 < 'x' end), false)
eq('nil compare error', pcall(function() return nil < 1 end), false)
eq('equal tables false', {} == {}, false)

-- 21. math edge cases
section('math edge cases')

eq('huge is infinity', math.huge == 1 / 0, true)
eq('negative huge', -math.huge < -1e300, true)
eq('infinity arithmetic', math.huge - math.huge ~= math.huge - math.huge, true)
eq('nan comparisons', 0 / 0 == 0 / 0, false)
eq('true division is not integer', 7 / 2, 3.5)
eq('modulo sign follows divisor', (-7) % 3, 2)
eq('modulo negative divisor', 7 % -3, -2)
eq('zero modulo', 0 % 5, 0)
eq('power of zero', 0 ^ 0, 1)
eq('negative exponent', 2 ^ -2, 0.25)
eq('floor negative', math.floor(-3.5), -4)
eq('ceil negative', math.ceil(-3.5), -3)
eq('precision boundary', 2 ^ 53 + 1 == 2 ^ 53, true)
eq('modf fraction', (select(2, math.modf(9.75))), 0.75)
eq('max with floats', math.max(-1, -1.5, -0.5), -0.5)

-- 22. large constant collections
section('large constants')

local big_numbers = {
  101, 202, 303, 404, 505, 606, 707, 808, 909, 1010,
  1111, 1212, 1313, 1414, 1515, 1616, 1717, 1818, 1919, 2020,
  2121, 2222, 2323, 2424, 2525, 2626, 2727, 2828, 2929, 3030,
  3131, 3232, 3333, 3434, 3535, 3636, 3737, 3838, 3939, 4040,
}
local number_sum = 0
for i = 1, #big_numbers do number_sum = number_sum + big_numbers[i] end
eq('forty constants', #big_numbers, 40)
eq('constant sum', number_sum, 82820)

local big_strings = {
  'alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel',
  'india', 'juliett', 'kilo', 'lima', 'mike', 'november', 'oscar', 'papa',
  'quebec', 'romeo', 'sierra', 'tango',
}
local string_bytes = 0
for i = 1, #big_strings do string_bytes = string_bytes + #big_strings[i] end
eq('twenty strings', #big_strings, 20)
eq('string byte total', string_bytes, 105)
eq('longest string', big_strings[14], 'november')

local lookup = {red = 1, green = 2, blue = 3, cyan = 4, magenta = 5, yellow = 6}
local lookup_sum = 0
for _, v in pairs(lookup) do lookup_sum = lookup_sum + v end
eq('hash constant table', lookup_sum, 21)
eq('hash constant read', lookup.yellow + lookup.red, 7)
eq('nested constant tables', ({a = {b = {c = {d = {e = 42}}}}}).a.b.c.d.e, 42)
eq('long string constant', #string.rep('ab', 100), 200)

-- 23. deeply nested expressions
section('deep expressions')

local deep1 = (((((((((1 + 2) * 3) - 4) * 5) + 6) * 7) - 8) * 9) + 10)
eq('ten level nesting', deep1, 1891)
eq('nested calls', string.upper(string.sub(string.rep('abc', 2), 2, 4)), 'BCA')
eq('nested concatenation', ('a' .. ('b' .. ('c' .. ('d' .. ('e'))))) .. 'f', 'abcdef')
eq('nested conditionals', ((1 < 2) and (3 > 2) and ((4 == 4) or false)) and 'yes' or 'no', 'yes')
eq('nested table access', ({x = {y = {z = {f = function() return {{1, 2, {3}}} end}}}}).x.y.z.f()[1][3][1], 3)
eq('parenthesised power', (2 + 3) ^ (1 + 1), 25)
eq('unary chains', - - - 5, -5)
eq('deep boolean', not (not (not (not (1 == 1)))), true)
eq('mixed operators', 2 + 3 * 4 ^ 2 - 10 / 5 % 3, 48)
eq('deep varargs', select('#', (function(...) return ... end)(1, 2, 3)), 3)

-- 24. custom macros
section('macros')

eq('STUDNUMBERS', STUDNUMBERS(41) + 1, 42)
eq('STUDSTRING', STUDSTRING('text'), 'text')
eq('STUDFUNCTIONS', STUDFUNCTIONS(function(v) return v * 2 end)(21), 42)
local macro_var = 'anon'
eq('STUDVARIABLES write form', STUDVARIABLES(macro_var, 'named'), 'named')
local macro_read = 'plain'
eq('STUDVARIABLES read form', STUDVARIABLES(macro_read), 'plain')
eq('STUDTABLES', #STUDTABLES({1, 2, 3}), 3)
eq('STUDCONTROLFLOW true', STUDCONTROLFLOW(true, 'yes', 'no'), 'yes')
eq('STUDCONTROLFLOW false', STUDCONTROLFLOW(false, 'yes', 'no'), 'no')
eq('STUDCONTROLFLOW numeric', STUDCONTROLFLOW(false), 0)
eq('macro nesting', STUDNUMBERS(1 + STUDNUMBERS(2) + 3), 6)

-- 25. summary
section('summary')

print(string.format('sections: %d, checks: %d, failures: %d', sections, checks, failures))
print(string.format('fingerprint: %d', fingerprint))
print(string.format('version: %s', _VERSION))
print(string.format('result: %s', failures == 0 and 'PASS' or 'FAIL'))
