local a = STUDNUMBERS(41)
print(a, a + 1, type(a))
local b = STUDNUMBERS(0.1)
print(b == 0.1, b)
print(STUDNUMBERS(-7), STUDNUMBERS(0))
local function twice(x) return STUDNUMBERS(x * 2) end
print(twice(3), twice(0.5), twice(-2))
print(STUDNUMBERS(2 ^ 53))
local s = STUDSTRING("hello")
print(s, #s, s:upper(), s == "hello")
print(STUDSTRING("a") .. STUDSTRING("b"), STUDSTRING("tab\there") == "tab\there")
local e = STUDSTRING("")
print(#e, e == "")
local f = STUDFUNCTIONS(function(x) return x * 3 end)
print(f(4))
local obj = { m = STUDFUNCTIONS(function(self, v) return v + 1 end) }
print(obj.m(obj, 1))
local v = 7
print(STUDVARIABLES(v))
v = STUDVARIABLES(v, 9)
print(v)
local t = STUDTABLES({ 1, 2, 3, x = "y" })
print(#t, t[2], t.x)
local sum = 0
for i = 1, #t do sum = sum + t[i] end
print(sum)
local flag = true
if STUDCONTROLFLOW(flag) then print("on") else print("off") end
print(STUDCONTROLFLOW(false), STUDCONTROLFLOW(nil), STUDCONTROLFLOW(0), STUDCONTROLFLOW(1))
print(STUDCONTROLFLOW(nil, "a", "b"), STUDCONTROLFLOW(1, "a", "b"), STUDCONTROLFLOW(false, 1, 2))
local calls = 0
local function probe() calls = calls + 1 return calls > 0 end
print(STUDCONTROLFLOW(probe()) and "yes" or "no", calls)
local STUDNUMBERS_magic = 41
print(STUDNUMBERS_magic + 1)
