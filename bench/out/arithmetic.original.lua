-- Arithmetic-heavy loop: the VM's dispatch, register file and arithmetic
-- handlers dominate here.
local sum = 0
local x = 1
for i = 1, 60000 do
  sum = sum + i * 2 - (i % 7)
  x = (x * 31 + 17) % 1000003
end
print("RESULT", sum, x)
