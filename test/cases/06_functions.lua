local function add(a, b) return a + b end
local function multi() return 1, 2, 3 end
local function pass(...) return select("#", ...), ... end
print(add(2, 3))
print(multi())
print((multi()))
local x, y = multi()
print(x, y)
print(pass("a", "b"))
local function fact(n) if n < 2 then return 1 end return n * fact(n - 1) end
print(fact(6))
local t = {}
function t.greet(self, who) return "hi " .. who end
function t:greet2(who) return "yo " .. who end
print(t.greet(t, "a"), t:greet2("b"))
local function apply(f, ...) return f(...) end
print(apply(add, 4, 5))
local default = function(a) return a or "dflt" end
print(default(nil), default("v"))
