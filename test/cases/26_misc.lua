local function sum(...)
  local total = 0
  for i = 1, select("#", ...) do
    local v = select(i, ...)
    total = total + (type(v) == "number" and v or 0)
  end
  return total
end
print(sum(1, 2, 3), sum(), sum("a", 5))
local t = { 5, 2, 8, 1 }
table.sort(t, function(a, b) return a > b end)
print(table.concat(t, ","))
table.sort(t)
print(table.concat(t, ",", 2, 3))
print(table.concat({}, ","), #table.concat({}))
table.insert(t, 1, 0)
print(table.concat(t, ","))
print(table.remove(t), table.remove(t, 1))
print(table.concat(t, ","))
local nested = { { 1, 2 }, { 3, 4 } }
local flat = {}
for _, row in ipairs(nested) do
  for _, v in ipairs(row) do flat[#flat + 1] = v end
end
print(table.concat(flat, ""))
local function strip(e) return (tostring(e):gsub("^.-:%d+: ", "")) end
local ok, err = pcall(function() assert(false) end)
print(ok, strip(err))
local ok2, err2 = pcall(function() assert(nil) end)
print(ok2, type(err2))
print(assert(1, "unused"))
print(pcall(error))
print(pcall(error, "with-object", 0))
