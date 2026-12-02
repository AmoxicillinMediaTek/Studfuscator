local base = { greet = function(self) return "hi " .. self.name end }
base.__index = base
local obj = setmetatable({ name = "obj" }, base)
print(obj:greet())
local callable = setmetatable({ value = 5 }, {
  __call = function(self, x) return self.value + (x or 0) end,
})
print(callable(), callable(10))
local left = setmetatable({ n = 1 }, {
  __concat = function(a, b)
    local an = type(a) == "table" and a.n or a
    local bn = type(b) == "table" and b.n or b
    return "cat:" .. an .. bn
  end,
  __lt = function(a, b) return a.n < b.n end,
  __le = function(a, b) return a.n <= b.n end,
})
local right = setmetatable({ n = 2 }, getmetatable(left))
print(left .. right, "x" .. right, left < right, left <= right, right > left)
local chain = setmetatable({}, { __index = setmetatable({}, { __index = { deep = "found" } }) })
print(chain.deep)
local counted = setmetatable({}, { __index = function(t, k) rawset(t, k, 0) return 0 end })
counted.a = nil
print(counted.a)
local readonly = setmetatable({}, { __newindex = function() error("readonly", 0) end })
print(pcall(function() readonly.x = 1 end))
local proxy = setmetatable({}, {
  __index = function(_, k) return k:upper() end,
  __len = function() return 42 end,
})
print(proxy.hello, #proxy)
