-- Nested function calls: exercises CALL/RETURN, activation setup and the
-- virtual call depth guard.
local function fib(n)
  if n < 2 then return n end
  return fib(n - 1) + fib(n - 2)
end

local function add(a, b)
  return a + b
end

local total = 0
for i = 1, 5000 do
  total = add(total, i)
end
print("RESULT", fib(17), total)
