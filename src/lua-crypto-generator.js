'use strict';

// Pure Lua 5.1 SHA-256/HMAC. Logic uses four-bit lookup tables because Lua
// 5.1 has doubles and no native bitwise operators.
const K = [1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];

function generateLuaCrypto(prefix) {
  const n = prefix || 'AT';
  const constants = K.join(',');
  return `local ${n}_MOD=4294967296
local ${n}_K={${constants}}
local ${n}_X,${n}_A={},{}
for i=0,15 do ${n}_X[i]={}; ${n}_A[i]={}; for j=0,15 do
  local a,b=i,j; local x,z,p=0,0,1
  for q=1,4 do local aa=a%2; local bb=b%2; if aa~=bb then x=x+p end; if aa==1 and bb==1 then z=z+p end; a=math.floor(a/2); b=math.floor(b/2); p=p*2 end
  ${n}_X[i][j]=x; ${n}_A[i][j]=z
end end
local function ${n}_op(x,y,t)
  local r,p=0,1
  for q=1,8 do local a=x%16; local b=y%16; r=r+t[a][b]*p; x=math.floor(x/16); y=math.floor(y/16); p=p*16 end
  return r
end
local function ${n}_xor(x,y) return ${n}_op(x,y,${n}_X) end
local function ${n}_and(x,y) return ${n}_op(x,y,${n}_A) end
local function ${n}_not(x) return 4294967295-x end
local function ${n}_rotr(x,n) local p=2^n; return math.floor(x/p)+(x%p)*2^(32-n) end
local function ${n}_sha(msg)
  local len=#msg; local bitlen=len*8; local pad=(56-(len+1)%64)%64
  msg=msg..string.char(128)..string.rep(string.char(0),pad)
  local hi=math.floor(bitlen/4294967296); local lo=bitlen%4294967296
  local function word(v) return string.char(math.floor(v/16777216)%256,math.floor(v/65536)%256,math.floor(v/256)%256,v%256) end
  msg=msg..word(hi)..word(lo)
  local h={1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225}
  local w={}
  for off=1,#msg,64 do
    for i=0,15 do local a,b,c,d=string.byte(msg,off+i*4,off+i*4+3); w[i]=a*16777216+b*65536+c*256+d end
    for i=16,63 do local x,y=w[i-15],w[i-2]; local s0=${n}_xor(${n}_xor(${n}_rotr(x,7),${n}_rotr(x,18)),math.floor(x/8)); local s1=${n}_xor(${n}_xor(${n}_rotr(y,17),${n}_rotr(y,19)),math.floor(y/1024)); w[i]=(w[i-16]+s0+w[i-7]+s1)%${n}_MOD end
    local a,b,c,d,e,f,g,z=h[1],h[2],h[3],h[4],h[5],h[6],h[7],h[8]
    for i=0,63 do
      local S1=${n}_xor(${n}_xor(${n}_rotr(e,6),${n}_rotr(e,11)),${n}_rotr(e,25)); local ch=${n}_xor(${n}_and(e,f),${n}_and(${n}_not(e),g))
      local t1=(z+S1+ch+${n}_K[i+1]+w[i])%${n}_MOD
      local S0=${n}_xor(${n}_xor(${n}_rotr(a,2),${n}_rotr(a,13)),${n}_rotr(a,22)); local maj=${n}_xor(${n}_xor(${n}_and(a,b),${n}_and(a,c)),${n}_and(b,c))
      local t2=(S0+maj)%${n}_MOD; z,g,f,e,d,c,b,a=g,f,e,(d+t1)%${n}_MOD,c,b,a,(t1+t2)%${n}_MOD
    end
    local v={a,b,c,d,e,f,g,z}; for i=1,8 do h[i]=(h[i]+v[i])%${n}_MOD end
  end
  local out={}; for i=1,8 do out[i]=word(h[i]) end; return table.concat(out)
end
local function ${n}_hmac(key,msg)
  if type(key)~='string' or type(msg)~='string' then error('invalid HMAC input',0) end
  if #key>64 then key=${n}_sha(key) end; key=key..string.rep(string.char(0),64-#key)
  local ipadParts,opadParts={},{}; for i=1,64 do local b=string.byte(key,i); ipadParts[i]=string.char(${n}_xor(b,54)); opadParts[i]=string.char(${n}_xor(b,92)) end
  return ${n}_sha(table.concat(opadParts)..${n}_sha(table.concat(ipadParts)..msg))
end
local function ${n}_eq(a,b)
  if type(a)~='string' or type(b)~='string' or #a~=#b then return false end
  local d=0; for i=1,#a do if string.byte(a,i)~=string.byte(b,i) then d=d+1 end end; return d==0
end`;
}

function generateVMVerifier(spec, keyHex, macHex) {
  const { P, BL, KM, MK, OM, PH, FM, BID, HD, F, mainSlot, FAIL } = spec;
  const key = Buffer.from(keyHex, 'hex'); const mac = Buffer.from(macHex, 'hex');
  const byteLiteral = (b) => '"' + Array.from(b, (x) => '\\' + String(x).padStart(3, '0')).join('') + '"';
  const x = 'AT';
  const lines = [
    `local function ${x}_payload()`, `  local p={}`, `  local function a(v)`,
    `    if type(v)~='number' or v<0 or v>4294967295 or v~=math.floor(v) then ${FAIL}() end`,
    `    p[#p+1]=string.char(math.floor(v/16777216)%256,math.floor(v/65536)%256,math.floor(v/256)%256,v%256)`,
    `  end`, `  a(#${P})`, `  for pi=1,#${P} do`, `    local co=${P}[pi]; local sh,ck=co[${F.SH}],co[${F.CK}]`,
    `    a(#ck)`, `    for ci=1,#ck do local key=ck[ci]; local ar=sh[key]; if type(ar)~='table' then ${FAIL}() end; a(key); a(#ar); for wi=1,#ar do a(ar[wi]) end end`,
    `    a(co[${F.CS}]); a(co[${F.N}])`,
    `    local bt=co[${F.BT}]; local keys={}; for k in pairs(bt) do keys[#keys+1]=k end; table.sort(keys); a(#keys); for i=1,#keys do a(keys[i]); a(bt[keys[i]]) end`,
    `    local uv=co[${F.UV}]; a(#uv); for i=1,#uv do a(uv[i][1]); a(uv[i][2]) end`,
    `    a(co[${F.NP}]); a(co[${F.VA}] and 1 or 0)`, `  end`,
    `  a(#${BL}); for i=1,#${BL} do a(string.byte(${BL},i)) end`,
    `  a(#${KM}); for i=1,#${KM} do a(${KM}[i]) end`,
    `  a(#${MK}); for i=1,#${MK} do for j=1,3 do a(${MK}[i][j]) end end`,
    `  a(#${PH}); for i=1,#${PH} do a(${PH}[i]) end`,
    `  a(#${OM}); for i=1,#${OM} do a(${OM}[i]) end`,
    `  a(#${FM}); for i=1,#${FM} do a(${FM}[i]) end`,
    `  a(${mainSlot})`,
    `  a(#${BID}); for i=1,#${BID} do a(${BID}[i]) end`,
    `  local dk={}; for i=1,#${OM} do dk[i]=${OM}[i] end; table.sort(dk); a(#dk); for i=1,#dk do a(dk[i]) end`,
    `  return table.concat(p)`, `end`,
    `local ${x}_key=${byteLiteral(key)}`, `local ${x}_expected=${byteLiteral(mac)}`,
    `-- VM_AUTHENTICATION_POINT`,
    `local ${x}_data=${x}_payload()`,
    `local ${x}_ok,${x}_actual=pcall(function() return ${x}_hmac(${x}_key,${x}_data) end)`,
    `if not ${x}_ok or not ${x}_eq(${x}_actual,${x}_expected) then ${FAIL}() end`,
    `local ${x}_external=rawget(_G,'STUDFUSCATOR_VERIFY_HMAC')`,
    `if ${x}_external~=nil then local ${x}_serviceOK,${x}_accepted=pcall(${x}_external,${BID},${x}_data,${x}_expected); if not ${x}_serviceOK or ${x}_accepted~=true then ${FAIL}() end end`,
  ];
  return lines.join('\n');
}

module.exports = { generateLuaCrypto, generateVMVerifier };
