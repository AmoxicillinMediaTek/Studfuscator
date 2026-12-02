g_counter = 0
g_counter = g_counter + 1
print(g_counter, type(g_counter))
print(_G.g_counter)
function g_func(x) return x * 2 end
print(g_func(21), type(g_func))
_global_str = "g"
print(_global_str .. "!")
local env = getfenv()
print(type(env), env == _G)
print(getfenv(0) ~= nil)
local f = loadstring("return 1 + 2")
print(f())
local g = loadstring("return ...", "chunk")
print(g("a", "b"))
setfenv(f, {})
print(pcall(f))
print(type(_G.print), _G["print"] == print)
local var = 1
print(_G.var)
local f2 = loadstring("local a = 5 return a * 2")
print(f2())
