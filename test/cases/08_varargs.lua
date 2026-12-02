local function count(...)
  local n = 0
  for _ in ipairs({ ... }) do n = n + 1 end
  return n, select("#", ...)
end
print(count(1, nil, 3))
local function tail(...) return ... end
print(tail(1, 2, 3))
local function mixed(a, ...) return a, ... end
print(mixed("x", "y", "z"))
print(select(2, "a", "b", "c"))
local function pack(...) return { n = select("#", ...), ... } end
local p = pack(7, 8)
print(p.n, p[1], p[2])

-- varargs assigned through local statements (multi-value contexts)
local function assign_one(...)
  local a = ...
  return tostring(a)
end
print(assign_one(7), assign_one(), assign_one(nil))

local function assign_many(...)
  local a, b, c = ...
  return tostring(a) .. '|' .. tostring(b) .. '|' .. tostring(c)
end
print(assign_many(1, 2, 3), assign_many(1), assign_many())

local function mixed_list(...)
  local a, b = 1, ...
  return tostring(a) .. '/' .. tostring(b)
end
print(mixed_list(9), mixed_list())

local function discarded(...)
  local a = 1, ...
  return a
end
print(discarded(1, 2, 3))

local function in_table(...)
  local t = {...}
  local head = {...}
  return #t, #head, tostring(t[1]) .. tostring(t[3])
end
print(in_table('p', 'q', 'r'))

local function in_call(...)
  return select('#', ...), (...)
end
print(in_call(4, 5, 6))

local function loop_over(...)
  local n = 0
  for i = 1, select('#', ...) do
    if select(i, ...) ~= nil then n = n + 1 end
  end
  return n
end
print(loop_over(1, nil, 3, nil), loop_over())
