local function make()
  local count = 0
  local function inc() count = count + 1 end
  local function get() return count end
  return inc, get
end
local inc, get = make()
inc()
inc()
print(get())
local fns = {}
do
  local shared = "s"
  for i = 1, 3 do
    fns[i] = function() return shared .. i end
  end
end
print(fns[1](), fns[2](), fns[3]())
local function outer()
  local v = 1
  return function()
    local function inner() v = v * 2 return v end
    return inner()
  end
end
local o = outer()
print(o(), o(), o())
local even, odd
even = function(n) if n == 0 then return true end return odd(n - 1) end
odd = function(n) if n == 0 then return false end return even(n - 1) end
print(even(10), odd(7))
local counter = 0
while counter < 2 do
  counter = counter + 1
  local captured = counter
  fns[counter] = function() return captured end
end
print(fns[1](), fns[2]())
