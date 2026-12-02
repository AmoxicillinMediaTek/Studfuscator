local x = 1
do
  local x = 2
  print(x)
  do
    local x = 3
    print(x)
  end
  print(x)
end
print(x)
local a = 1
local function shadow()
  local a = 10
  a = a + 1
  return a
end
print(shadow(), a)
for i = 1, 2 do
  local y = i * 10
  print(y)
end
print(type(y))
local big = 0
for i = 1, 100 do big = big + i end
print(big)
