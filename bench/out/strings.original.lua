-- String building and pattern scanning.
local parts = {}
for i = 1, 3000 do
  parts[i] = "item" .. i .. ":" .. (i * 3)
end
local joined = table.concat(parts, ",")
local count = 0
for _ in string.gmatch(joined, "item") do
  count = count + 1
end
print("RESULT", #joined, count)
