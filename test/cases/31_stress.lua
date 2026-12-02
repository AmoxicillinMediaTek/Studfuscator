-- generated stress case: many prototypes, closures, tables and loops
local function unit1(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 1)
  end
  local function inner(x) return acc + x * 1 end
  local t = { acc, a, b, tag = "unit1" }
  return inner(#t), t.tag
end
local function unit2(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 2)
  end
  local function inner(x) return acc + x * 2 end
  local t = { acc, a, b, tag = "unit2" }
  return inner(#t), t.tag
end
local function unit3(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 3)
  end
  local function inner(x) return acc + x * 3 end
  local t = { acc, a, b, tag = "unit3" }
  return inner(#t), t.tag
end
local function unit4(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 4)
  end
  local function inner(x) return acc + x * 4 end
  local t = { acc, a, b, tag = "unit4" }
  return inner(#t), t.tag
end
local function unit5(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 5)
  end
  local function inner(x) return acc + x * 5 end
  local t = { acc, a, b, tag = "unit5" }
  return inner(#t), t.tag
end
local function unit6(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 6)
  end
  local function inner(x) return acc + x * 6 end
  local t = { acc, a, b, tag = "unit6" }
  return inner(#t), t.tag
end
local function unit7(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 7)
  end
  local function inner(x) return acc + x * 7 end
  local t = { acc, a, b, tag = "unit7" }
  return inner(#t), t.tag
end
local function unit8(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 8)
  end
  local function inner(x) return acc + x * 8 end
  local t = { acc, a, b, tag = "unit8" }
  return inner(#t), t.tag
end
local function unit9(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 9)
  end
  local function inner(x) return acc + x * 9 end
  local t = { acc, a, b, tag = "unit9" }
  return inner(#t), t.tag
end
local function unit10(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 10)
  end
  local function inner(x) return acc + x * 10 end
  local t = { acc, a, b, tag = "unit10" }
  return inner(#t), t.tag
end
local function unit11(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 11)
  end
  local function inner(x) return acc + x * 11 end
  local t = { acc, a, b, tag = "unit11" }
  return inner(#t), t.tag
end
local function unit12(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 12)
  end
  local function inner(x) return acc + x * 12 end
  local t = { acc, a, b, tag = "unit12" }
  return inner(#t), t.tag
end
local function unit13(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 13)
  end
  local function inner(x) return acc + x * 13 end
  local t = { acc, a, b, tag = "unit13" }
  return inner(#t), t.tag
end
local function unit14(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 14)
  end
  local function inner(x) return acc + x * 14 end
  local t = { acc, a, b, tag = "unit14" }
  return inner(#t), t.tag
end
local function unit15(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 15)
  end
  local function inner(x) return acc + x * 15 end
  local t = { acc, a, b, tag = "unit15" }
  return inner(#t), t.tag
end
local function unit16(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 16)
  end
  local function inner(x) return acc + x * 16 end
  local t = { acc, a, b, tag = "unit16" }
  return inner(#t), t.tag
end
local function unit17(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 17)
  end
  local function inner(x) return acc + x * 17 end
  local t = { acc, a, b, tag = "unit17" }
  return inner(#t), t.tag
end
local function unit18(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 18)
  end
  local function inner(x) return acc + x * 18 end
  local t = { acc, a, b, tag = "unit18" }
  return inner(#t), t.tag
end
local function unit19(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 19)
  end
  local function inner(x) return acc + x * 19 end
  local t = { acc, a, b, tag = "unit19" }
  return inner(#t), t.tag
end
local function unit20(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 20)
  end
  local function inner(x) return acc + x * 20 end
  local t = { acc, a, b, tag = "unit20" }
  return inner(#t), t.tag
end
local function unit21(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 21)
  end
  local function inner(x) return acc + x * 21 end
  local t = { acc, a, b, tag = "unit21" }
  return inner(#t), t.tag
end
local function unit22(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 22)
  end
  local function inner(x) return acc + x * 22 end
  local t = { acc, a, b, tag = "unit22" }
  return inner(#t), t.tag
end
local function unit23(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 23)
  end
  local function inner(x) return acc + x * 23 end
  local t = { acc, a, b, tag = "unit23" }
  return inner(#t), t.tag
end
local function unit24(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 24)
  end
  local function inner(x) return acc + x * 24 end
  local t = { acc, a, b, tag = "unit24" }
  return inner(#t), t.tag
end
local function unit25(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 25)
  end
  local function inner(x) return acc + x * 25 end
  local t = { acc, a, b, tag = "unit25" }
  return inner(#t), t.tag
end
local function unit26(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 26)
  end
  local function inner(x) return acc + x * 26 end
  local t = { acc, a, b, tag = "unit26" }
  return inner(#t), t.tag
end
local function unit27(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 27)
  end
  local function inner(x) return acc + x * 27 end
  local t = { acc, a, b, tag = "unit27" }
  return inner(#t), t.tag
end
local function unit28(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 28)
  end
  local function inner(x) return acc + x * 28 end
  local t = { acc, a, b, tag = "unit28" }
  return inner(#t), t.tag
end
local function unit29(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 29)
  end
  local function inner(x) return acc + x * 29 end
  local t = { acc, a, b, tag = "unit29" }
  return inner(#t), t.tag
end
local function unit30(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 30)
  end
  local function inner(x) return acc + x * 30 end
  local t = { acc, a, b, tag = "unit30" }
  return inner(#t), t.tag
end
local function unit31(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 31)
  end
  local function inner(x) return acc + x * 31 end
  local t = { acc, a, b, tag = "unit31" }
  return inner(#t), t.tag
end
local function unit32(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 32)
  end
  local function inner(x) return acc + x * 32 end
  local t = { acc, a, b, tag = "unit32" }
  return inner(#t), t.tag
end
local function unit33(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 33)
  end
  local function inner(x) return acc + x * 33 end
  local t = { acc, a, b, tag = "unit33" }
  return inner(#t), t.tag
end
local function unit34(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 34)
  end
  local function inner(x) return acc + x * 34 end
  local t = { acc, a, b, tag = "unit34" }
  return inner(#t), t.tag
end
local function unit35(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 35)
  end
  local function inner(x) return acc + x * 35 end
  local t = { acc, a, b, tag = "unit35" }
  return inner(#t), t.tag
end
local function unit36(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 36)
  end
  local function inner(x) return acc + x * 36 end
  local t = { acc, a, b, tag = "unit36" }
  return inner(#t), t.tag
end
local function unit37(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 37)
  end
  local function inner(x) return acc + x * 37 end
  local t = { acc, a, b, tag = "unit37" }
  return inner(#t), t.tag
end
local function unit38(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 38)
  end
  local function inner(x) return acc + x * 38 end
  local t = { acc, a, b, tag = "unit38" }
  return inner(#t), t.tag
end
local function unit39(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 39)
  end
  local function inner(x) return acc + x * 39 end
  local t = { acc, a, b, tag = "unit39" }
  return inner(#t), t.tag
end
local function unit40(a, b)
  local acc = 0
  for j = 1, 5 do
    acc = acc + (a * j) % (b + 40)
  end
  local function inner(x) return acc + x * 40 end
  local t = { acc, a, b, tag = "unit40" }
  return inner(#t), t.tag
end
local results = {}
local tags = {}
do local v, tag = unit1(1, 2) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit2(2, 3) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit3(3, 4) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit4(4, 5) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit5(5, 6) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit6(6, 7) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit7(7, 8) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit8(8, 9) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit9(9, 10) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit10(10, 11) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit11(11, 12) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit12(12, 13) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit13(13, 14) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit14(14, 15) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit15(15, 16) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit16(16, 17) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit17(17, 18) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit18(18, 19) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit19(19, 20) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit20(20, 21) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit21(21, 22) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit22(22, 23) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit23(23, 24) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit24(24, 25) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit25(25, 26) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit26(26, 27) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit27(27, 28) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit28(28, 29) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit29(29, 30) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit30(30, 31) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit31(31, 32) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit32(32, 33) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit33(33, 34) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit34(34, 35) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit35(35, 36) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit36(36, 37) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit37(37, 38) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit38(38, 39) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit39(39, 40) results[#results+1] = v tags[#tags+1] = tag end
do local v, tag = unit40(40, 41) results[#results+1] = v tags[#tags+1] = tag end
local sum = 0
for _, v in ipairs(results) do sum = sum + v end
print(#results, sum)
print(table.concat(tags, ","))
local byTag = {}
for i = 1, #tags do byTag[tags[i]] = results[i] end
local names = {}
for k in pairs(byTag) do names[#names+1] = k end
table.sort(names)
print(table.concat(names, "|"))
print(byTag.unit7, byTag.unit40)
