-- Roblox-style event callbacks: a handler table invoked every "frame".
local handlers = {}
for i = 1, 50 do
  handlers[i] = function(x)
    return x + i
  end
end

local total = 0
for frame = 1, 500 do
  for i = 1, 50 do
    total = total + handlers[i](frame)
  end
end
print("RESULT", total)
