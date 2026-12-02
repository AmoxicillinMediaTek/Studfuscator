local t = { 1, 2, 3 }
print(unpack(t))
print(unpack(t, 2))
print(unpack(t, 2, 3))
print(select("#", unpack(t)))
print(select(-1, "a", "b", "c"))
print(select(2, "a", "b", "c"))
local function call(f, ...) return f(unpack({ ... })) end
print(call(function(...) return select("#", ...) end, 1, 2, 3))
local args = { "x", "y" }
print(string.format("%s-%s", unpack(args)))
local big = {}
for i = 1, 5 do big[i] = i * 2 end
print(unpack(big, 2, 4))
print(table.concat({ unpack(t) }, "+"))
