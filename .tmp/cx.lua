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
    AT_X[base]=0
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
local missing=0
for i=0,65535 do if AT_X[i]==nil then missing=missing+1 end end
print('missing', missing)
print('xor(5,3)', AT_bxor(5,3), 'band', AT_band(5,3))
print('rotr', AT_rotr(305419896, 8))
print('shr', AT_shr(305419896, 8))
print('bnot', AT_bnot(0))
