local function classify(n)
  if n < 0 then
    return "neg"
  elseif n == 0 then
    return "zero"
  else
    return "pos"
  end
end
print(classify(-3), classify(0), classify(9))
local i = 0
while i < 3 do
  i = i + 1
  if i == 2 then
    print("skip", i)
  else
    print("while", i)
  end
end
repeat
  i = i - 1
until i == 0
print("after repeat", i)
for j = 1, 5 do
  if j % 2 == 0 then
    print("even", j)
  end
end
for j = 10, 1, -3 do print("down", j) end
for j = 1, 0 do print("never") end
local sum = 0
for j = 1, 10 do
  if j > 5 then break end
  sum = sum + j
end
print("sum", sum)
