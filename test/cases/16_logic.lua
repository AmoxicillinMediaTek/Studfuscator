local function side(tag, val)
  io.write(tag)
  return val
end
print()
local a = side("A", false) and side("B", true)
print(a)
local b = side("C", true) or side("D", false)
print(b)
local c = side("E", nil) or side("F", 0) or side("G", 1)
print(c)
local d = (1 < 2) and (3 > 2) and "both" or "none"
print(d)
print(false or nil, nil and 1, 1 and 2, 0 and "zero", "" or "empty")
local x = 5
local msg = x > 10 and "big" or x > 3 and "medium" or "small"
print(msg)
print(not not 1, not not nil, not 0)
local t = {}
local r = t.missing and t.missing.deep or "default"
print(r)
