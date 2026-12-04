-- Table reads, writes and dynamic string keys.
local t = {}
for i = 1, 20000 do
  t[i] = i * 2
end
local sum = 0
for i = 1, #t do
  sum = sum + t[i]
end
local m = {}
for i = 1, 5000 do
  local key = "k" .. (i % 100)
  m[key] = (m[key] or 0) + i
end
print("RESULT", sum, m.k1)
