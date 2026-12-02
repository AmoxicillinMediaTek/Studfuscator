local a, b, c, d = 2, 3, 4, 5
print(a + b * c - d / a % b ^ 2)
print((a + b) * (c - d) / 2)
print(1 + 2 == 3, 2 * 3 ~= 7, -a ^ 2, (-a) ^ 2)
print(1 < 2 == true)
print(#"abc" + 1, -#"abc")
print(2 .. 3 + 4)
print("a" .. "b" .. 1 .. 2)
local function t() return 1, 2, 3 end
print(t() + 1)
print((t()))
local x = 0
x = x + 1 x = x * 10 x = x - 5
print(x)
print(10 % 3 * 2, 10 * 3 % 4, 2 ^ 3 ^ 2)
print(not (1 == 2) and "ok" or "bad")
print(1 and 2 or 3, nil and 2 or 3, false or false or 4)
local arr = { 10, 20, 30 }
print(arr[1] + arr[2] * arr[3], arr[#arr], #arr + 0)
local m = { n = { k = 5 } }
print(m.n.k ^ 2, -m.n.k)
print(("x"):rep(3) == "xxx", 3 > 2 and 2 < 3)
