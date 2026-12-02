local a = 1
local b = 2.5
local c = a + b
print(c, a - b, a * b, b / a, a % b, 2 ^ 10)
local s = "con" .. "cat"
print(s, #s, -a, not a, not nil)
local t = nil
print(t == nil, t ~= nil, a == 1, a ~= 2, a < 2, a > 0, a <= 1, a >= 1)
print(true and "yes" or "no", false and "yes" or "no", nil or "fallback")
