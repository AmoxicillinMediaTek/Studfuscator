local AT_MOD=4294967296
local AT_K={1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298}
local AT_floor=math.floor
local AT_bxor,AT_band,AT_bnot,AT_rotr,AT_shr
local AT_b32=bit32
if AT_b32 then
  AT_bxor=function(x,y) return AT_b32.bxor(x,y) end
  AT_band=function(x,y) return AT_b32.band(x,y) end
  AT_bnot=function(x) return AT_b32.bnot(x) end
  AT_rotr=function(x,k) return AT_b32.rrotate(x,k) end
  AT_shr=function(x,k) return AT_b32.rshift(x,k) end
elseif bit then
  local AT_bt=bit
  AT_bxor=function(x,y) return AT_bt.bxor(x,y)%AT_MOD end
  AT_band=function(x,y) return AT_bt.band(x,y)%AT_MOD end
  AT_bnot=function(x) return AT_bt.bnot(x)%AT_MOD end
  AT_rotr=function(x,k) return AT_bt.ror(x,k)%AT_MOD end
  AT_shr=function(x,k) return AT_bt.rshift(x,k)%AT_MOD end
else
  local AT_X={}
  for i=0,255 do
    local base=i*256
    local ih=AT_floor(i/2)*256
    local ip=i%2
    AT_X[base]=i
    for j=1,255 do
      local v=AT_X[ih+AT_floor(j/2)]*2
      if ip~=(j%2) then v=v+1 end
      AT_X[base+j]=v
    end
  end
  local function AT_xor32(x,y)
    local x0=x%256; local y0=y%256
    local x1=AT_floor(x/256)%256; local y1=AT_floor(y/256)%256
    local x2=AT_floor(x/65536)%256; local y2=AT_floor(y/65536)%256
    local x3=AT_floor(x/16777216); local y3=AT_floor(y/16777216)
    return AT_X[x0*256+y0]+AT_X[x1*256+y1]*256+AT_X[x2*256+y2]*65536+AT_X[x3*256+y3]*16777216
  end
  AT_bxor=AT_xor32
  AT_band=function(x,y) return (x+y-AT_xor32(x,y))/2 end
  AT_bnot=function(x) return 4294967295-x end
  AT_rotr=function(x,k) local p=2^k; return (AT_floor(x/p)+(x%p)*2^(32-k))%AT_MOD end
  AT_shr=function(x,k) return AT_floor(x/2^k) end
end
local function AT_sha(msg)
  local len=#msg; local bitlen=len*8; local pad=(56-(len+1)%64)%64
  msg=msg..string.char(128)..string.rep(string.char(0),pad)
  local hi=AT_floor(bitlen/4294967296); local lo=bitlen%4294967296
  local function word(v) return string.char(AT_floor(v/16777216)%256,AT_floor(v/65536)%256,AT_floor(v/256)%256,v%256) end
  msg=msg..word(hi)..word(lo)
  local h={1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225}
  local w={}
  for off=1,#msg,64 do
    for i=0,15 do local a,b,c,d=string.byte(msg,off+i*4,off+i*4+3); w[i]=a*16777216+b*65536+c*256+d end
    for i=16,63 do local x,y=w[i-15],w[i-2]; local s0=AT_bxor(AT_bxor(AT_rotr(x,7),AT_rotr(x,18)),AT_shr(x,3)); local s1=AT_bxor(AT_bxor(AT_rotr(y,17),AT_rotr(y,19)),AT_shr(y,10)); w[i]=(w[i-16]+s0+w[i-7]+s1)%AT_MOD end
    local a,b,c,d,e,f,g,z=h[1],h[2],h[3],h[4],h[5],h[6],h[7],h[8]
    for i=0,63 do
      local S1=AT_bxor(AT_bxor(AT_rotr(e,6),AT_rotr(e,11)),AT_rotr(e,25)); local ch=AT_bxor(AT_band(e,f),AT_band(AT_bnot(e),g))
      local t1=(z+S1+ch+AT_K[i+1]+w[i])%AT_MOD
      local S0=AT_bxor(AT_bxor(AT_rotr(a,2),AT_rotr(a,13)),AT_rotr(a,22)); local maj=AT_bxor(AT_bxor(AT_band(a,b),AT_band(a,c)),AT_band(b,c))
      local t2=(S0+maj)%AT_MOD; z,g,f,e,d,c,b,a=g,f,e,(d+t1)%AT_MOD,c,b,a,(t1+t2)%AT_MOD
    end
    local v={a,b,c,d,e,f,g,z}; for i=1,8 do h[i]=(h[i]+v[i])%AT_MOD end
  end
  local out={}; for i=1,8 do out[i]=word(h[i]) end; return table.concat(out)
end
local function AT_hmac(key,msg)
  if type(key)~='string' or type(msg)~='string' then error('invalid HMAC input',0) end
  if #key>64 then key=AT_sha(key) end; key=key..string.rep(string.char(0),64-#key)
  local ipadParts,opadParts={},{}; for i=1,64 do local b=string.byte(key,i); ipadParts[i]=string.char(AT_bxor(b,54)); opadParts[i]=string.char(AT_bxor(b,92)) end
  return AT_sha(table.concat(opadParts)..AT_sha(table.concat(ipadParts)..msg))
end
local function AT_eq(a,b)
  if type(a)~='string' or type(b)~='string' or #a~=#b then return false end
  local d=0; for i=1,#a do if string.byte(a,i)~=string.byte(b,i) then d=d+1 end end; return d==0
end
print(AT_hmac("key","The quick brown fox jumps over the lazy dog"))
