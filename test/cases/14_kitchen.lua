local Account = {}
Account.__index = Account
function Account.new(owner, balance)
  return setmetatable({ owner = owner, balance = balance or 0, log = {} }, Account)
end
function Account:deposit(n)
  if type(n) ~= "number" or n <= 0 then error("bad amount", 2) end
  self.balance = self.balance + n
  self.log[#self.log + 1] = "dep+" .. n
  return self.balance
end
function Account:withdraw(n)
  if n > self.balance then return false, "insufficient" end
  self.balance = self.balance - n
  self.log[#self.log + 1] = "wd-" .. n
  return true, self.balance
end

local acc = Account.new("ada", 100)
acc:deposit(50)
local ok, res = acc:withdraw(30)
print(ok, res, acc.balance, acc.owner)
print(acc:withdraw(1000))
print(table.concat(acc.log, ","))

local function map(t, f)
  local out = {}
  for i, v in ipairs(t) do out[i] = f(v) end
  return out
end
local squares = map({ 1, 2, 3, 4 }, function(x) return x * x end)
print(table.concat(squares, " "))

local memo = {}
local function fib(n)
  if memo[n] then return memo[n] end
  local v
  if n < 2 then v = n else v = fib(n - 1) + fib(n - 2) end
  memo[n] = v
  return v
end
print(fib(20))

local words = { "banana", "apple", "cherry" }
table.sort(words, function(a, b) return #a < #b end)
print(table.concat(words, "|"))

local glyphs = { ["{"] = "}", ["["] = "]" }
local acc2 = {}
for i = 1, 3 do
  local open = i % 2 == 1 and "{" or "["
  acc2[#acc2 + 1] = open .. glyphs[open]
end
print(table.concat(acc2, ""))
