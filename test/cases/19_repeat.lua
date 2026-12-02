local i = 0
repeat
  local step = i + 1
  i = step
until step >= 3
print(i)
local n = 0
repeat
  n = n + 1
  if n == 2 then
    n = n + 10
  end
until n > 5
print(n)
local tries = 0
local function attempt() tries = tries + 1 return tries >= 3 end
repeat until attempt()
print(tries)
local k = 10
repeat
  local k2 = k - 1
  k = k2
until k2 <= 7
print(k)
