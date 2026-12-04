local function add(a,b) return a+b end
local s = 0
for i = 1, 200000 do s = add(s, 1) end
print("RESULT", s)
