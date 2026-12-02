local function range(n)
  local i = 0
  return function()
    i = i + 1
    if i <= n then return i, i * i end
  end
end
for i, sq in range(4) do print(i, sq) end
local t = { a = 1, b = 2 }
local keys = {}
for k in pairs(t) do keys[#keys + 1] = k end
table.sort(keys)
print(table.concat(keys, ","))
for i, v in ipairs({ "p", "q", "r" }) do
  if v == "q" then print("found", i, v) end
end
local n = 0
for _ in pairs(t) do n = n + 1 end
print("count", n)
