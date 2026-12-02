local Animal = {}
Animal.__index = Animal
function Animal.new(name, sound)
  local self = setmetatable({}, Animal)
  self.name = name
  self.sound = sound
  self.energy = 10
  return self
end
function Animal:speak()
  self.energy = self.energy - 1
  return self.name .. " says " .. self.sound
end

local Dog = setmetatable({}, { __index = Animal })
Dog.__index = Dog
function Dog.new(name)
  local self = Animal.new(name, "woof")
  return setmetatable(self, Dog)
end
function Dog:fetch()
  return self.name .. " fetches (" .. self.energy .. ")"
end

local pets = { Dog.new("rex"), Dog.new("fido") }
for _, p in ipairs(pets) do
  print(p:speak())
  print(p:fetch())
end
print(getmetatable(pets[1]) == Dog, Dog.__index == Dog)

local Stack = {}
Stack.__index = Stack
function Stack.new() return setmetatable({ items = {}, size = 0 }, Stack) end
function Stack:push(v) self.size = self.size + 1 self.items[self.size] = v end
function Stack:pop()
  if self.size == 0 then return nil end
  local v = self.items[self.size]
  self.items[self.size] = nil
  self.size = self.size - 1
  return v
end
local s = Stack.new()
for i = 1, 4 do s:push(i * i) end
local out = {}
while true do
  local v = s:pop()
  if v == nil then break end
  out[#out + 1] = v
end
print(table.concat(out, " "), s.size)
