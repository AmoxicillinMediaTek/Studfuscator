local t = { 10, 20, 30, x = "y", [5] = "five" }
print(#t, t[1], t[3], t.x, t[5])
t.z = "new"
t[1] = 99
print(t.z, t[1], #t)
local nested = { a = { b = { c = 7 } } }
print(nested.a.b.c, nested["a"]["b"]["c"])
local keys = {}
for k, v in pairs({ 1, 2, 3 }) do keys[#keys + 1] = k end
table.sort(keys)
print(table.concat(keys, ","))
local out = {}
for k, v in ipairs({ "a", "b" }) do out[#out + 1] = k .. "=" .. v end
print(table.concat(out, " "))
print(type({}), type(1), type("s"), type(nil), type(print), type(true))
