local __sf_floor = math.floor
local __sf_tostring = tostring
local __sf_iter = (function()
  local __sf_next, __sf_getmetatable, __sf_type, __sf_rawget, __sf_error, __sf_select = next, getmetatable, type, rawget, error, select
  return function(...)
  if __sf_select("#", ...) > 1 then
    return ...
  end
  local value = ...
  local mt = __sf_getmetatable(value)
  local iterate
  if __sf_type(mt) == "table" then
    iterate = __sf_rawget(mt, "__iter")
  end
  if iterate then
    return iterate(value)
  end
  if __sf_type(value) == "table" then
    return __sf_next, value, nil
  end
  __sf_error("attempt to iterate a non-table value", 2)
end
end)()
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
    print("  FAIL " .. __sf_tostring(name) .. " (" .. __sf_tostring(detail) .. ")")
  end
  return ok
end
local function eq(name, got, want)
  return check(name, got == want, tostring(got) .. " ~= " .. tostring(want))
end
local function section(title)
  sections = sections + 1
  print(string.format("[%02d] %s", sections, title))
end
section("type annotations")
local count = 41
local label = "answer"
local flag = true
local nothing = nil
local maybe = nil
local name_or_number = "seven"
eq("annotated number", count + 1, 42)
eq("annotated string", #label, 6)
eq("annotated boolean", flag, true)
eq("annotated nil", nothing, nil)
eq("optional type holds nil", maybe, nil)
maybe = 7
eq("optional type holds a value", maybe, 7)
eq("union type value", name_or_number, "seven")
local function typed(a, b, c)
  return a + b + (c or 0)
end
eq("typed parameters", typed(1, 2), 3)
eq("typed optional parameter", typed(1, 2, 3), 6)
section("types")
local pair = {["first"] = 3, ["second"] = 4}
local person = {["name"] = "ada", ["age"] = 36}
local callback = function(n, s)
  return n > 0 and s == "ok"
end
local mapping = {["one"] = 1, ["two"] = 2}
local numbers = {5, 6, 7}
local boxed = {["value"] = 9}
local maybe_named = "present"
local id = 12
eq("table type field", pair.first + pair.second, 7)
eq("intersection type fields", person.name .. tostring(person.age), "ada36")
eq("function type call", callback(1, "ok"), true)
eq("function type call false", callback(0, "ok"), false)
eq("indexer type keys", mapping.one + mapping.two, 3)
eq("array type length", #numbers, 3)
eq("generic alias value", boxed.value, 9)
eq("optional generic alias", maybe_named, "present")
eq("exported alias value", id, 12)
local function identity(value)
  return value
end
eq("generic function", identity("typed"), "typed")
section("casts")
local raw = 5
local as_number = raw
local as_any = (raw)
local casted_pair = ({["first"] = 1, ["second"] = 2})
local summed = (as_number) + (as_any) + casted_pair.second
eq("cast keeps value", as_number, 5)
eq("nested cast", summed, 12)
eq("cast in a call", string.upper(("cast")), "CAST")
eq("cast of a table literal", casted_pair.first, 1)
eq("cast does not change the type", type(as_number), "number")
section("compound assignment")
local total = 10
total = total + 5
total = total - 3
total = total * 2
total = total / 2
total = total % 7
total = total ^ 2
eq("arithmetic chain", total, 25)
local text = "ab"
text = text .. "cd"
text = text .. tostring(1)
eq("concat assignment", text, "abcd1")
local floor_total = 17
floor_total = __sf_floor(floor_total / 5)
eq("floor division assignment", floor_total, 3)
local counter = {["value"] = 0, ["list"] = {1, 2, 3}}
counter.value = counter.value + 40
do
  local __sf_obj = counter.list
  local __sf_key = 1
  __sf_obj[__sf_key] = __sf_obj[__sf_key] + 10
end
eq("field assignment", counter.value, 40)
eq("index assignment", counter.list[1], 11)
local calls = 0
local function next_counter()
  calls = calls + 1
  return counter
end
do
  local __sf_obj_2 = next_counter()
  __sf_obj_2.value = __sf_obj_2.value + 2
end
eq("target prefix evaluated once", calls, 1)
eq("target prefix result stored", counter.value, 42)
local key_calls = 0
local function key()
  key_calls = key_calls + 1
  return "value"
end
do
  local __sf_key_2 = key()
  counter[__sf_key_2] = counter[__sf_key_2] + 1
end
eq("index key evaluated once", key_calls, 1)
eq("index key result stored", counter.value, 43)
local eval_order = {}
local function note(tag)
  eval_order[#eval_order + 1] = tag
  return tag
end
local order_table = {["a"] = 1, ["b"] = 10}
do
  local __sf_key_3 = note("key") and "a" or "a"
  order_table[__sf_key_3] = order_table[__sf_key_3] + 2
end
eq("target is evaluated before the value", table.concat(eval_order, ","), "key")
eq("compound assignment on a computed key", order_table.a, 3)
section("floor division")
eq("floor division positive", __sf_floor(7 / 2), 3)
eq("floor division negative dividend", __sf_floor(-7 / 2), -4)
eq("floor division negative divisor", __sf_floor(7 / -2), -4)
eq("floor division both negative", __sf_floor(-7 / -2), 3)
eq("floor division exact", __sf_floor(8 / 2), 4)
eq("floor division literal", __sf_floor(5 / 2) * 2, 4)
eq("floor division precedence", 2 + __sf_floor(10 / 4), 4)
eq("modulo matches floor", -7 % 2, 1)
local dividend = -9
eq("floor division mixed", __sf_floor(dividend / 4), -3)
section("if expressions")
local if_a = (function(...)
  if count > 10 then
    return "big"
  else
    return "small"
  end
end)(...)
local if_b = (function(...)
  if count > 100 then
    return "huge"
  elseif count > 40 then
    return "large"
  elseif count > 10 then
    return "big"
  else
    return "small"
  end
end)(...)
local if_c = (function(...)
  if flag then
    return nil
  else
    return "never"
  end
end)(...)
local if_d = (function(...)
  if nothing then
    return "nil is falsy"
  else
    return "else branch"
  end
end)(...)
local if_e = {["a"] = (function(...)
  if flag then
    return 1
  else
    return 2
  end
end)(...), ["b"] = (function(...)
  if not flag then
    return 1
  else
    return 2
  end
end)(...)}
eq("if expression true branch", if_a, "big")
eq("if expression elseif chain", if_b, "large")
eq("if expression nil branch", if_c, nil)
eq("if expression else branch", if_d, "else branch")
eq("if expression in table", if_e.a + if_e.b, 3)
local if_calls = 0
local function touch(tag)
  if_calls = if_calls + 1
  return tag
end
local lazy = (function(...)
  if true then
    return touch("taken")
  else
    return touch("skipped")
  end
end)(...)
eq("if expression result", lazy, "taken")
eq("if expression is lazy", if_calls, 1)
local nested_if = (function(...)
  if flag then
    return ((function(...)
  if count > 10 then
    return "yes"
  else
    return "no"
  end
end)(...))
  else
    return "other"
  end
end)(...)
eq("nested if expression", nested_if, "yes")
local function classify(n)
  return (function()
  if n < 0 then
    return "negative"
  elseif n == 0 then
    return "zero"
  else
    return "positive"
  end
end)()
end
eq("if expression in return", classify(0), "zero")
eq("if expression in return positive", classify(3), "positive")
eq("if expression as an argument", string.upper((function(...)
  if flag then
    return "up"
  else
    return "down"
  end
end)(...)), "UP")
section("string interpolation")
local who = "world"
local interp_a = "hello " .. __sf_tostring(who)
local interp_b = "1 + 1 = " .. __sf_tostring(1 + 1)
local interp_c = "flags: " .. __sf_tostring(true) .. "/" .. __sf_tostring(false) .. "/" .. __sf_tostring(nil)
local interp_d = "percent 100% and " .. __sf_tostring(#who) .. " chars"
local interp_e = __sf_tostring(interp_a) .. " again"
local interp_f = __sf_tostring((function(...)
  if flag then
    return "on"
  else
    return "off"
  end
end)(...))
local interp_g = "a\nb"
local interp_h = "nested " .. __sf_tostring("deep " .. __sf_tostring(who)) .. " end"
eq("interpolation basic", interp_a, "hello world")
eq("interpolation expression", interp_b, "1 + 1 = 2")
eq("interpolation literals", interp_c, "flags: true/false/nil")
eq("interpolation percent", interp_d, "percent 100% and 5 chars")
eq("interpolation of an interpolation", interp_e, "hello world again")
eq("interpolation of an if expression", interp_f, "on")
eq("interpolation newline", #interp_g, 3)
eq("nested interpolation", interp_h, "nested deep world end")
local interp_i = __sf_tostring(1.5) .. " " .. __sf_tostring(2) .. " " .. __sf_tostring(-3) .. " " .. __sf_tostring("")
eq("interpolation numbers", interp_i, "1.5 2 -3 ")
section("continue")
local odds = {}
do
  local __sf_done = false
  for i = 1, 10 do
    repeat
      if i % 2 == 0 then
        break
      end
      odds[#odds + 1] = i
      break
    until true
    if __sf_done then
      break
    end
  end
end
eq("continue in numeric for", #odds, 5)
eq("continue keeps order", odds[5], 9)
local skipped = 0
local kept = 0
local values = {1, 2, 3, 4, 5, 6}
do
  local __sf_done_2 = false
  for _, v in __sf_iter(values) do
    repeat
      if v == 4 then
        break
      end
      kept = kept + 1
      if v == 3 then
        break
      end
      skipped = skipped + 1
      break
    until true
    if __sf_done_2 then
      break
    end
  end
end
eq("continue with later statements", kept, 5)
eq("continue jumps over the rest", skipped, 4)
local while_hits = 0
local n = 0
do
  local __sf_done_3 = false
  while n < 6 do
    repeat
      n = n + 1
      if n % 3 == 0 then
        break
      end
      while_hits = while_hits + 1
      break
    until true
    if __sf_done_3 then
      break
    end
  end
end
eq("continue in while", while_hits, 4)
eq("continue does not skip the condition", n, 6)
local repeat_hits = 0
local r = 0
do
  local __sf_done_4 = false
  repeat
    repeat
      r = r + 1
      if r % 2 == 0 then
        break
      end
      repeat_hits = repeat_hits + 1
      break
    until true
    if __sf_done_4 then
      break
    end
  until r >= 5
end
eq("continue in repeat", repeat_hits, 3)
eq("continue keeps the until test", r, 5)
local break_after_continue = 0
do
  local __sf_done_5 = false
  for i = 1, 100 do
    repeat
      if i < 3 then
        break
      end
      if i > 5 then
        __sf_done_5 = true
        break
      end
      break_after_continue = break_after_continue + i
      break
    until true
    if __sf_done_5 then
      break
    end
  end
end
eq("break after continue", break_after_continue, 3 + 4 + 5)
local nested_continue = 0
for i = 1, 3 do
  do
    local __sf_done_6 = false
    for j = 1, 3 do
      repeat
        if j == 2 then
          break
        end
        nested_continue = nested_continue + 1
        break
      until true
      if __sf_done_6 then
        break
      end
    end
  end
end
eq("continue in a nested loop", nested_continue, 6)
do
  local collected = 0
  do
    local __sf_done_7 = false
    for i = 1, 4 do
      repeat
        do
          if i == 2 then
            break
          end
        end
        collected = collected + i
        break
      until true
      if __sf_done_7 then
        break
      end
    end
  end
  eq("continue inside a do block", collected, 8)
end
section("generalized iteration")
local table_sum = 0
for _, v in __sf_iter({1, 2, 3, 4}) do
  table_sum = table_sum + v
end
eq("iterate a table literal", table_sum, 10)
local named = {["a"] = 1, ["b"] = 2, ["c"] = 3}
local named_sum = 0
local named_keys = 0
for k, v in __sf_iter(named) do
  named_sum = named_sum + v
  named_keys = named_keys + 1
end
eq("iterate a table value", named_sum, 6)
eq("iterate a table key count", named_keys, 3)
local single = 0
for k in __sf_iter({10, 20, 30}) do
  single = single + k
end
eq("single variable binds the key", single, 6)
local arrow = {}
for k, v in __sf_iter({["x"] = 1, ["y"] = 2}) do
  arrow[#arrow + 1] = k .. "=" .. tostring(v)
end
table.sort(arrow)
eq("generalized iteration yields keys", table.concat(arrow, ","), "x=1,y=2")
local custom_iter = 0
local custom = setmetatable({}, {["__iter"] = function(self)
  local i = 0
  return function()
  i = i + 1
  return i
end
end})
for value in __sf_iter(custom) do
  custom_iter = custom_iter + value
  if value >= 4 then
    break
  end
end
eq("__iter metamethod", custom_iter, 10)
local pairs_sum = 0
for _, v in __sf_iter(pairs({1, 2, 3})) do
  pairs_sum = pairs_sum + v
end
eq("classic pairs protocol", pairs_sum, 6)
local ipairs_sum = 0
for _, v in __sf_iter(ipairs({4, 5, 6})) do
  ipairs_sum = ipairs_sum + v
end
eq("classic ipairs protocol", ipairs_sum, 15)
local explicit_sum = 0
for _, v in next, {1, 2, 3} do
  explicit_sum = explicit_sum + v
end
eq("explicit iterator triple", explicit_sum, 6)
section("functions")
local function sum_all(...)
  local total = 0
  for i = 1, select("#", ...) do
    total = total + (select(i, ...))
  end
  return total
end
eq("vararg sum", sum_all(1, 2, 3, 4), 10)
eq("vararg count", select("#", sum_all()), 1)
eq("vararg passthrough", sum_all(1, sum_all(2, 3)), 6)
local function multi()
  return 7, "seven"
end
local m_value, m_text = multi()
eq("multiple returns", m_value, 7)
eq("multiple returns second", m_text, "seven")
local function fib(n)
  if n < 2 then
    return n
  end
  return fib(n - 1) + fib(n - 2)
end
eq("recursion", fib(10), 55)
local function make_counter(start)
  local value = start
  return function()
  value = value + 1
  return value
end
end
local counter_a = make_counter(0)
local counter_b = make_counter(100)
counter_a()
counter_a()
counter_b()
eq("closures keep separate state", counter_a(), 3)
eq("closures keep separate state again", counter_b(), 102)
local Point = {}
Point.__index = Point
Point.new = function(x, y)
  return setmetatable({["x"] = x, ["y"] = y}, Point)
end
Point.shift = function(self, dx, dy)
  self.x = self.x + dx
  self.y = self.y + dy
  return self
end
local moved = Point.new(1, 2):shift(3, 4)
eq("typed method", moved.x, 4)
eq("typed method second field", moved.y, 6)
section("tables")
local nested = {["a"] = {["b"] = {["c"] = 42}}}
eq("typed nested table", nested.a.b.c, 42)
local array = {"x", "y", "z"}
eq("typed array length", #array, 3)
eq("typed array value", array[2], "y")
local mixed = {1, 2, ["three"] = 3, ["four"] = 4}
eq("mixed table array part", mixed[1] + mixed[2], 3)
eq("mixed table hash part", mixed.three + mixed.four, 7)
local built = {}
for i = 1, 4 do
  built[#built + 1] = i * i
end
eq("built table length", #built, 4)
eq("built table sum", built[1] + built[2] + built[3] + built[4], 30)
section("attributes")
local limit = 10
local const_sum = 0
for i = 1, limit do
  const_sum = const_sum + i
end
eq("const binding", const_sum, 55)
local function native_add(a, b)
  return a + b
end
eq("@native function", native_add(20, 22), 42)
local function checked_mul(a, b)
  return a * b
end
eq("@checked function", checked_mul(6, 7), 42)
local function old_add(a, b)
  return a + b
end
eq("@deprecated function", old_add(40, 2), 42)
local function both(a, b)
  return a + b
end
eq("unattributed function", both(1, 2), 3)
section("runtime surface")
local roblox_hits = 0
if type(game) == "userdata" then
  roblox_hits = roblox_hits + 1
  local Players = game:GetService("Players")
  local part = Instance.new("Part")
  task.wait(0)
  workspace.Gravity = 196.2
  roblox_hits = roblox_hits + (#Players:GetPlayers() + (part and 1 or 0))
end
eq("roblox api references are preserved, not emulated", roblox_hits, 0)
eq("roblox globals are globals", game, nil)
local function describe_runtime()
  return (function()
  if type(game) == "userdata" then
    return "roblox"
  else
    return "plain lua"
  end
end)()
end
eq("runtime detected at run time", describe_runtime(), "plain lua")
section("summary")
print(string.format("sections: %d, checks: %d, failures: %d", sections, checks, failures))
print(string.format("fingerprint: %d", fingerprint))
print(string.format("version: %s", _VERSION))
print(string.format("result: %s", failures == 0 and "PASS" or "FAIL"))
