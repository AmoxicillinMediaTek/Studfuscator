-- Coroutine resume/yield traffic around VM calls.
local function producer(n)
  return coroutine.wrap(function()
    for i = 1, n do
      coroutine.yield(i * 2)
    end
  end)
end

local total = 0
local p = producer(20000)
for _ = 1, 20000 do
  total = total + p()
end
print("RESULT", total)
