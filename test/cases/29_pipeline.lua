local function split(s, sep)
  local out = {}
  local pattern = "([^" .. sep .. "]+)"
  for part in s:gmatch(pattern) do out[#out + 1] = part end
  return out
end
local words = split("the quick brown fox jumps", " ")
print(#words, words[1], words[5])
local counts = {}
for _, w in ipairs(words) do
  counts[w] = (counts[w] or 0) + 1
end
local keys = {}
for k in pairs(counts) do keys[#keys + 1] = k end
table.sort(keys)
local rendered = {}
for _, k in ipairs(keys) do rendered[#rendered + 1] = k .. "=" .. counts[k] end
print(table.concat(rendered, "&"))

local text = "alpha beta gamma"
local upper = text:gsub("%a+", function(w) return w:sub(1, 1):upper() .. w:sub(2) end)
print(upper)

local csv = "a,1\nb,2\nc,3"
local total = 0
local names = {}
for name, num in csv:gmatch("(%a+),(%d+)") do
  names[#names + 1] = name
  total = total + tonumber(num)
end
print(table.concat(names, ""), total)

local function justify(s, width)
  local pad = width - #s
  if pad <= 0 then return s end
  local left = math.floor(pad / 2)
  return string.rep(" ", left) .. s .. string.rep(" ", pad - left)
end
for _, w in ipairs({ "a", "bb", "ccc" }) do
  print("[" .. justify(w, 5) .. "]")
end

local encoded = {}
for i = 1, #text do
  local byte = text:byte(i)
  encoded[i] = string.format("%02x", byte)
end
print(table.concat(encoded, ""))
print(("Hello"):lower():upper():sub(2, 3))
