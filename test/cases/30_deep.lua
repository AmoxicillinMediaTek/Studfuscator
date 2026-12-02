local function fib(n)
  if n < 2 then return n end
  return fib(n - 1) + fib(n - 2)
end
print(fib(15))
local function ackermann(m, n)
  if m == 0 then return n + 1 end
  if n == 0 then return ackermann(m - 1, 1) end
  return ackermann(m - 1, ackermann(m, n - 1))
end
print(ackermann(2, 3))
local function tailfact(n, acc)
  if n <= 1 then return acc end
  return tailfact(n - 1, n * acc)
end
print(tailfact(10, 1))
local grid = {}
for i = 1, 4 do
  grid[i] = {}
  for j = 1, 4 do
    grid[i][j] = i * j
  end
end
local sum = 0
for i = 1, 4 do
  for j = 1, 4 do
    sum = sum + grid[i][j]
  end
end
print(sum)
local tri = {}
local function pascal(n)
  for i = 1, n do
    tri[i] = { 1 }
    for j = 2, i do
      tri[i][j] = (tri[i - 1][j - 1] or 0) + (tri[i - 1][j] or 0)
    end
  end
end
pascal(6)
print(table.concat(tri[6], " "))
local acc = 0
for i = 1, 1000 do
  if i % 3 == 0 or i % 5 == 0 then acc = acc + i end
end
print(acc)
