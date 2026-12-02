local a = NUCNUMBERS(41)
print(a, a + 1, type(a))
local b = NUCNUMBERS(0.1)
print(b == 0.1, b)
print(NUCNUMBERS(-7), NUCNUMBERS(0))
local function twice(x) return NUCNUMBERS(x * 2) end
print(twice(3), twice(0.5), twice(-2))
print(NUCNUMBERS(2 ^ 53))
local s = NUCSTRING("hello")
print(s, #s, s:upper(), s == "hello")
print(NUCSTRING("a") .. NUCSTRING("b"), NUCSTRING("tab\there") == "tab\there")
local e = NUCSTRING("")
print(#e, e == "")
local f = NUCFUNCTIONS(function(x) return x * 3 end)
print(f(4))
local obj = { m = NUCFUNCTIONS(function(self, v) return v + 1 end) }
print(obj.m(obj, 1))
local v = 7
print(NUCVARIABLES(v))
v = NUCVARIABLES(v, 9)
print(v)
local t = NUCTABLES({ 1, 2, 3, x = "y" })
print(#t, t[2], t.x)
local sum = 0
for i = 1, #t do sum = sum + t[i] end
print(sum)
local flag = true
if NUCCONTROLFLOW(flag) then print("on") else print("off") end
print(NUCCONTROLFLOW(false), NUCCONTROLFLOW(nil), NUCCONTROLFLOW(0), NUCCONTROLFLOW(1))
print(NUCCONTROLFLOW(nil, "a", "b"), NUCCONTROLFLOW(1, "a", "b"), NUCCONTROLFLOW(false, 1, 2))
local calls = 0
local function probe() calls = calls + 1 return calls > 0 end
print(NUCCONTROLFLOW(probe()) and "yes" or "no", calls)
local NUCNUMBERS_magic = 41
print(NUCNUMBERS_magic + 1)
