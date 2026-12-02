local function counter()
  local n = 0
  return function()
    n = n + 1
    return n
  end
end
local c1, c2 = counter(), counter()
print(c1(), c1(), c2(), c1())
local fns = {}
for i = 1, 3 do
  fns[i] = function() return i end
end
print(fns[1](), fns[2](), fns[3]())
local function outer()
  local x = 10
  local function mid()
    local function inner() x = x + 1 return x end
    return inner()
  end
  return mid(), mid()
end
print(outer())
