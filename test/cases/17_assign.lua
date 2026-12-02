local a, b = 1, 2
a, b = b, a
print(a, b)
local t = {}
t.x, t.y = 10, 20
print(t.x, t.y)
local i = 1
local arr = { 1, 2, 3 }
i, arr[i] = 2, 99
print(i, arr[1], arr[2])
local p, q, r = (function() return 1, 2 end)()
print(p, q, r)
local m, n = 1
print(m, n)
local s = {}
s[1], s[2] = "a"
print(s[1], s[2])
local u, v = 1, 2, 3
print(u, v)
local function two() return "x", "y" end
local g = two()
local h, k = two(), "z"
print(g, h, k)
