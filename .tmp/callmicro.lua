local function id(x) return x end
local s = 0
for i = 1, 200000 do s = s + id(i) end
print("RESULT", s)
