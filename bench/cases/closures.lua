-- Closure construction and upvalue access.
local function counter(start)
  local n = start
  return function(step)
    n = n + step
    return n
  end
end

local total = 0
for i = 1, 500 do
  local c = counter(i)
  for j = 1, 20 do
    total = total + c(j)
  end
end
print("RESULT", total)
