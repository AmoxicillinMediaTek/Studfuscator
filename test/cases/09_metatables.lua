local Vec = {}
Vec.__index = Vec
function Vec.new(x, y)
  return setmetatable({ x = x, y = y }, Vec)
end
function Vec:len2() return math.sqrt(self.x ^ 2 + self.y ^ 2) end
Vec.__add = function(a, b) return Vec.new(a.x + b.x, a.y + b.y) end
Vec.__tostring = function(v) return "(" .. v.x .. "," .. v.y .. ")" end
Vec.__eq = function(a, b) return a.x == b.x and a.y == b.y end
local v = Vec.new(3, 4)
print(tostring(v), v:len2())
local w = v + Vec.new(1, 1)
print(tostring(w))
print(v == Vec.new(3, 4))
local proxy = setmetatable({}, { __index = function(_, k) return "missing:" .. k end })
print(proxy.abc)
local guard = setmetatable({}, {
  __newindex = function(t, k, val) rawset(t, k, val * 2) end,
})
guard.n = 5
print(guard.n)
print(getmetatable(v) == Vec)
