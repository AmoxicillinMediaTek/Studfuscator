local name = "world"
print(("hello " .. name):upper())
print(("abc"):sub(2):rep(2))
print(1 .. 2, 1.5 .. "", ("x"):byte())
print(#("a" .. "b" .. "c"))
local s = "line1\nline2\ttab\\backslash\"quote\65\066"
print(s)
print([[long
string]])
print([==[with ]] inside]==])
print(("%d-%s"):format(7, "lucky"))
print(("aXbXc"):gsub("X", function() return "-" end))
print(("abc"):gsub("(%w)", { a = "A", b = "B" }))
for w in ("one two three"):gmatch("%a+") do io.write(w, ".") end
print()
local parts = {}
for k, v in string.gmatch("k1=v1;k2=v2", "(%w+)=(%w+)") do parts[#parts + 1] = k .. ":" .. v end
print(table.concat(parts, ","))
print(string.find("hello world", "wor", 1, true))
print(("  trim me  "):match("^%s*(.-)%s*$") .. "|")

-- Lua 5.1 escape semantics: only the listed escapes are special, everything
-- else keeps the escaped character literally (\x41 is "x41", not "A").
print("a\q", #"a\q", "\x41", #"\x41", "\\z", #"\\z")
print("\65\066\067", "\a\b\f\v" == string.char(7, 8, 12, 11))
print(#"\0001", ("\000x"):byte(1), ("\000x"):byte(2))
