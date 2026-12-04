-- Game-like update loop: method calls, table field access and arithmetic.
local entity = { x = 0, y = 0, hp = 100 }

function entity:update(dt)
  self.x = self.x + dt * 2
  self.y = self.y + dt * 3
  self.hp = self.hp - dt
  return self.x + self.y
end

local total = 0
for _ = 1, 20000 do
  total = total + entity:update(0.016)
end
print("RESULT", total, entity.x, entity.hp)
