-- studfuscator | .gg/KKDyJPCvXz
local _Ux5OEEPeKN = (function()
  local V8R6j5wo2e, _e2yDZiw, _M8Mo61b, fuLR16kz, _6LXh7ZZcBry, AIqtMVg4u2, g6glQoPi84, _X5ui4h, _AfrNfeGE, _t8lwDIPud = tonumber, type, error, pairs, select, tostring, unpack, getfenv, setmetatable, rawset
  local xAzneVqpP3H, Chq1cX, _7xgEQH5BdcI = string.byte, string.char, table.concat
  local _NOObrH29 = math.floor
  local UEU8t1c1By = 16777216
  local taMFcG = 1048576
  local _rG8OzOflI = 20000
  local UB37gck1u9 = "\127\112\248\071\124\054\199\193\176\173\171\117\041\127\103\111\094\104\102\089\093"
  local ESrJaPad9p = {6640892,9655823,9088635,7953262,13060945,6640892,6712289,7953262}
  local _hleLXM4UJH5 = {{16512939,7817987,0},{1006137,3437577,2818891},{6706221,12000165,8359747},{9769337,13994185,0},{8422805,2989501,0}}
  local _dCqAWzPT = {17224,51278,110448,114624,17132,19111,92316,96286,19749,41712,18923,5649,16905,116178,34314,119434,23222,64573,114434,6473,67868,65819,76492,117904,64971,3974,112826,106153,93196,99878,33240,70622,72132,101931,100299,37855,20929,24137,104942,43017,117107,65557,105980,42796,38142,14621,89336,89572,8146,99597,19182,73715}
  local _piyqKp9Z = {3,1,4,2}
  local al5Sagw = {5,6,2,4,8,7,1,3}
  local NVfhAdQy = {23,231,129,207,251,222,142,62,11,110,169,135,153,134,46,38}
  local _mARsFBsBIlY, x6MajeWOA = 459974, 521297
  if _mARsFBsBIlY > x6MajeWOA then _mARsFBsBIlY = _mARsFBsBIlY - x6MajeWOA end
  local _nJnHUzZ = {{2,11,false,8,{[1720862]={11495704,2169267,12095362,0,6966420,11495704,3175404,9918448,9769337,14287727,11495704,2169267,7248559,12530795,253893,11495704,3175404,501644,5522916,5732183,1468996,5187678,14068073,2761458,136788,11495704,2169267,4450618,0,14951303,5276881,3175404,8053243,2761458,6739618,5276881,2169267,11279119,0,1523906}},{1720862},{},{[679760]=1,[141884]=8}},{0,11,true,26,{[536420]={3053482,2169267,13151987,0,0,3489744,9212226,9770920,1276495,6694853,11495704,5187678,5227373,1276495,15520717,11495704,2169267,15787908,11045832,11324627,11495704,4181541,7501455,4037953,7646761,2254756,12612588,6108902,13807290,839374,15758330,4181541,8814324,11045832,8696381,11495704,10218363,2835574,2761458,16004956,11460422,13870131,13151987,12530795,14937934,3053482,2169267,16635029,0,0,271451,3175404,7516262,12530795,717419},[421591]={3489744,2169267,5913506,0,14080287,13945937,3175404,3209784,9769337,9602183,11495704,3175404,1546485,0,2026942,2254756,11606451,2776199,9769337,15176793,11495704,9212226,14019235,1276495,4051671,3489744,4181541,6332834,2761458,12119464,11495704,3175404,10190582,2761458,3502737,2254756,12612588,14214007,12530795,8635809,2254756,13077747,8809656,5522916,2066949,2254756,12612588,16298634,15292253,990696,832332,15934237,16635029,12530795,12941415},[421766]={4394522,4181541,14643876,5522916,281543,11495704,4181541,2888162,15292253,6571570,15758330,4181541,2108103,12530795,136788,5276881,2169267,9469123,0,8610769}},{421591,536420,421766},{},{[96822]=1,[119900]=13,[601030]=22}}}
  local w1LN1FB97A7, _EJISoh5GQ = {}, {}

  -- integrity seal
  local function mJKvmDnxE()
    local h = 625544
    for p = 1, #_nJnHUzZ do
      local co = _nJnHUzZ[p]
      local sh, ck = co[5], co[6]
      for c = 1, #ck do
        local arr = sh[ck[c]]
        for i = 1, #arr do h = (h * 31 + arr[i]) % 16777213 end
      end
    end
    for i = 1, #UB37gck1u9 do h = (h * 31 + xAzneVqpP3H(UB37gck1u9, i)) % 16777213 end
    for i = 1, #ESrJaPad9p do h = (h * 31 + ESrJaPad9p[i]) % 16777213 end
    return h
  end

  local ZpCmng, McUw2nkP = 0, 1
  -- runtime guards
  local function _p26gctCN()
    local co = _nJnHUzZ[1]
    local arr = co[5][co[6][1]]
    local s = 1
    local lim = 24
    if #arr < lim then lim = #arr end
    for i = 1, lim do
      local m = _hleLXM4UJH5[(i - 1) % 5 + 1]
      s = (s * 17 + (((arr[i] * m[2]) % 16777216 - m[3]) % 16777216)) % 1000003
    end
    return s
  end
  local function _8WQrJh5As()
    error("114,70,197,106,47,131,55,29,94,17,78,150,158,127,242,248", 0)
  end
  local function QzhVAyvvpg()
    if mJKvmDnxE() ~= 3805330 then _8WQrJh5As() end
    local c = 0
    for k in fuLR16kz(w1LN1FB97A7) do c = c + 1 end
    if c ~= 2 then _8WQrJh5As() end
    for i = 1, #_nJnHUzZ do if _e2yDZiw(w1LN1FB97A7[_nJnHUzZ[i]]) ~= 'function' then _8WQrJh5As() end end
    if #_nJnHUzZ ~= 2 then _8WQrJh5As() end
    if _p26gctCN() ~= 482337 then _8WQrJh5As() end
    do local m = _hleLXM4UJH5[1]
      if (m[1] * m[2]) % 16777216 ~= 1 then _8WQrJh5As() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _8WQrJh5As() end end
    do local m = _hleLXM4UJH5[2]
      if (m[1] * m[2]) % 16777216 ~= 1 then _8WQrJh5As() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _8WQrJh5As() end end
    do local m = _hleLXM4UJH5[3]
      if (m[1] * m[2]) % 16777216 ~= 1 then _8WQrJh5As() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _8WQrJh5As() end end
    do local m = _hleLXM4UJH5[4]
      if (m[1] * m[2]) % 16777216 ~= 1 then _8WQrJh5As() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _8WQrJh5As() end end
    do local m = _hleLXM4UJH5[5]
      if (m[1] * m[2]) % 16777216 ~= 1 then _8WQrJh5As() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _8WQrJh5As() end end
    if _e2yDZiw(V8R6j5wo2e) ~= 'function' then _8WQrJh5As() end
    if _e2yDZiw(xAzneVqpP3H) ~= 'function' then _8WQrJh5As() end
    if _e2yDZiw(_7xgEQH5BdcI) ~= 'function' then _8WQrJh5As() end
    if _e2yDZiw(_NOObrH29) ~= 'function' then _8WQrJh5As() end
    return true
  end
  local _8TFiL1zneE = { 135, 219, 983 }
  local function TaR4rx()
    ZpCmng = 0
    McUw2nkP = McUw2nkP + 1
    if McUw2nkP > #_8TFiL1zneE then McUw2nkP = 1 end
    if mJKvmDnxE() ~= 3805330 then _8WQrJh5As() end
    return ZpCmng
  end
  local function _Phx2MIuJW1(d)
    if d > 20000 then _8WQrJh5As() end
    return d
  end

  local _iLTFlI = { n = 0 }
  local function _NGhHxAUzr(...) return { n = _6LXh7ZZcBry('#', ...), ... } end

  -- pure Lua 5.1 SHA-256 and HMAC-SHA-256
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

  -- authenticate serialized VM tables before constructing the dispatcher
  local function AT_payload()
    local p={}
    local function a(v)
      if type(v)~='number' or v<0 or v>4294967295 or v~=math.floor(v) then _8WQrJh5As() end
      p[#p+1]=string.char(math.floor(v/16777216)%256,math.floor(v/65536)%256,math.floor(v/256)%256,v%256)
    end
    a(#_nJnHUzZ)
    for pi=1,#_nJnHUzZ do
      local co=_nJnHUzZ[pi]; local sh,ck=co[5],co[6]
      a(#ck)
      for ci=1,#ck do local key=ck[ci]; local ar=sh[key]; if type(ar)~='table' then _8WQrJh5As() end; a(key); a(#ar); for wi=1,#ar do a(ar[wi]) end end
      a(co[2]); a(co[4])
      local bt=co[8]; local keys={}; for k in pairs(bt) do keys[#keys+1]=k end; table.sort(keys); a(#keys); for i=1,#keys do a(keys[i]); a(bt[keys[i]]) end
      local uv=co[7]; a(#uv); for i=1,#uv do a(uv[i][1]); a(uv[i][2]) end
      a(co[1]); a(co[3] and 1 or 0)
    end
    a(#UB37gck1u9); for i=1,#UB37gck1u9 do a(string.byte(UB37gck1u9,i)) end
    a(#ESrJaPad9p); for i=1,#ESrJaPad9p do a(ESrJaPad9p[i]) end
    a(#_hleLXM4UJH5); for i=1,#_hleLXM4UJH5 do for j=1,3 do a(_hleLXM4UJH5[i][j]) end end
    a(#_piyqKp9Z); for i=1,#_piyqKp9Z do a(_piyqKp9Z[i]) end
    a(#_dCqAWzPT); for i=1,#_dCqAWzPT do a(_dCqAWzPT[i]) end
    a(#al5Sagw); for i=1,#al5Sagw do a(al5Sagw[i]) end
    a(2)
    a(#NVfhAdQy); for i=1,#NVfhAdQy do a(NVfhAdQy[i]) end
    local dk={}; for i=1,#_dCqAWzPT do dk[i]=_dCqAWzPT[i] end; table.sort(dk); a(#dk); for i=1,#dk do a(dk[i]) end
    return table.concat(p)
  end
  local AT_key="\158\233\016\215\239\041\104\197\199\240\150\068\229\255\038\107\254\157\114\016\245\008\045\127\060\157\129\012\062\072\026\104"
  local AT_expected="\164\091\231\123\121\113\108\214\195\224\223\112\255\132\251\070\030\203\249\029\173\208\100\230\213\176\097\239\218\089\046\121"
  -- VM_AUTHENTICATION_POINT
  local AT_data=AT_payload()
  local AT_ok,AT_actual=pcall(function() return AT_hmac(AT_key,AT_data) end)
  if not AT_ok or not AT_eq(AT_actual,AT_expected) then _8WQrJh5As() end
  local AT_external=rawget(_G,'STUDFUSCATOR_VERIFY_HMAC')
  if AT_external~=nil then local AT_serviceOK,AT_accepted=pcall(AT_external,NVfhAdQy,AT_data,AT_expected); if not AT_serviceOK or AT_accepted~=true then _8WQrJh5As() end end

  local function aMbRt8Zmaz(jL1YZe3AvWo)
    local QC1AQn = (jL1YZe3AvWo - 1) * 4
    local _b7kGdm6 = (ESrJaPad9p[QC1AQn + 1] * 5115621 % 16777216 - 1232230) % 16777216
    local _2e3UDblo7 = (ESrJaPad9p[QC1AQn + 2] * 5115621 % 16777216 - 1232230) % 16777216
    local _ViVcBOsM8Wi = (ESrJaPad9p[QC1AQn + 3] * 5115621 % 16777216 - 1232230) % 16777216
    local kdLlVkfxqOL = (ESrJaPad9p[QC1AQn + 4] * 5115621 % 16777216 - 1232230) % 16777216
    local QRE8iZEfRJ1 = 1 + _ViVcBOsM8Wi % 11
    local aPJcc64xN9d = {}
    local xkYuSTGZ2hu = {}
    local m7u0A4Kr = 0
    for _7YxtI1BenTo = 1, _2e3UDblo7 do
      m7u0A4Kr = m7u0A4Kr + 1
      xkYuSTGZ2hu[m7u0A4Kr] = Chq1cX((xAzneVqpP3H(UB37gck1u9, _b7kGdm6 + _7YxtI1BenTo) + _7YxtI1BenTo * QRE8iZEfRJ1 + _ViVcBOsM8Wi) % 256)
      if m7u0A4Kr >= 128 or _7YxtI1BenTo == _2e3UDblo7 then
        aPJcc64xN9d[#aPJcc64xN9d + 1] = _7xgEQH5BdcI(xkYuSTGZ2hu)
        xkYuSTGZ2hu = {}
        m7u0A4Kr = 0
      end
    end
    local _8Akpby3X8sz = _7xgEQH5BdcI(aPJcc64xN9d)
    if kdLlVkfxqOL == 1 then return V8R6j5wo2e(_8Akpby3X8sz) end
    return _8Akpby3X8sz
  end
  local ylafbq = _AfrNfeGE({}, { __index = function(uLHTrMtM3dW, mysMNvpR) local _DSO4WI = aMbRt8Zmaz(mysMNvpR) _t8lwDIPud(uLHTrMtM3dW, mysMNvpR, _DSO4WI) return _DSO4WI end })

  local _Spn2Sy2, _EguoOnh, HL8xDZ, _7kdBSSHPGi

  local function QdaLgTua(rkATRUNhWTq)
    local _LoZBUtWfl5d, _8YDosyZp2 = rkATRUNhWTq[5], rkATRUNhWTq[6]
    local xsfADE9bo7h, _A2BSDP = rkATRUNhWTq[2], rkATRUNhWTq[4]
    local qHKQXz = {}
    local Yn4DLWhtnY5 = 0
    for rYhYbDqp59v = 1, #_8YDosyZp2 do
      local kYlQOPoR = _LoZBUtWfl5d[_8YDosyZp2[rYhYbDqp59v]]
      local _f7L2g6Q6x = _A2BSDP - (rYhYbDqp59v - 1) * xsfADE9bo7h
      if _f7L2g6Q6x > xsfADE9bo7h then _f7L2g6Q6x = xsfADE9bo7h end
      for meBoraBfK = 0, _f7L2g6Q6x - 1 do
        local _3napo2BXd = meBoraBfK * 5
        qHKQXz[Yn4DLWhtnY5 + 1] = (13994185 * kYlQOPoR[_3napo2BXd + 4] % UEU8t1c1By - 0) % UEU8t1c1By
        qHKQXz[Yn4DLWhtnY5 + 2] = (3437577 * kYlQOPoR[_3napo2BXd + 2] % UEU8t1c1By - 2818891) % UEU8t1c1By
        qHKQXz[Yn4DLWhtnY5 + 3] = (2989501 * kYlQOPoR[_3napo2BXd + 5] % UEU8t1c1By - 0) % UEU8t1c1By
        qHKQXz[Yn4DLWhtnY5 + 4] = (12000165 * kYlQOPoR[_3napo2BXd + 3] % UEU8t1c1By - 8359747) % UEU8t1c1By
        Yn4DLWhtnY5 = Yn4DLWhtnY5 + 4
      end
    end
    return qHKQXz
  end

  w1LN1FB97A7[_nJnHUzZ[1]] = function(NBW7Ifhtr)
    local _XMBUA2Za = QdaLgTua(NBW7Ifhtr)
    local function _3HVpqpKSEXL(_aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt, ...)
      local eoHsVai0_0, eoHsVai0_1 = ...
      local eoHsVai0_2, eoHsVai0_3, eoHsVai0_4
      local _SrIJg0, _jTbUBj1bdT, _SkQQfC7w8, TniXXwppq = _aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt
      local DMuZVE4e = _iLTFlI
      do
        eoHsVai0_0 = eoHsVai0_0
      end
      do
        eoHsVai0_1 = eoHsVai0_1
      end
      do
        eoHsVai0_3 = eoHsVai0_0
      end
      do
        eoHsVai0_4 = eoHsVai0_1
      end
      do
        eoHsVai0_2 = eoHsVai0_3 + eoHsVai0_4
      end
      do
        eoHsVai0_0 = eoHsVai0_0
      end
      do
        return eoHsVai0_2
      end
    end
    return { run = _3HVpqpKSEXL }
  end
  w1LN1FB97A7[_nJnHUzZ[2]] = function(NBW7Ifhtr)
    local _XMBUA2Za = QdaLgTua(NBW7Ifhtr)
    local function _3HVpqpKSEXL(_aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt, ...)
      local eoHsVai0_0, eoHsVai0_1, eoHsVai0_2, eoHsVai0_3, eoHsVai0_4, eoHsVai0_5, eoHsVai0_6, eoHsVai0_7, eoHsVai0_8, eoHsVai0_9, eoHsVai0_10
      local _SrIJg0, _jTbUBj1bdT, _SkQQfC7w8, TniXXwppq = _aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt
      local DMuZVE4e = _iLTFlI
      local _KWrTMlr = _iLTFlI
      local siIchNY = _aho9WFux[1]
      local _GtWHXJG5E = _6LXh7ZZcBry('#', ...) - siIchNY
      if _GtWHXJG5E < 0 then _GtWHXJG5E = 0 end
      _KWrTMlr = { n = _GtWHXJG5E }
      for _7rn1KJoo = 1, _GtWHXJG5E do _KWrTMlr[_7rn1KJoo] = _6LXh7ZZcBry(siIchNY + _7rn1KJoo, ...) end
      local pc = 96822
      while true do
        if pc == 96822 then
          do
            eoHsVai0_0 = nil
          end
          do
            eoHsVai0_1 = _EguoOnh(_nJnHUzZ[1], {})
          end
          do
            eoHsVai0_0 = eoHsVai0_1
          end
          do
            eoHsVai0_1 = 0
          end
          do
            eoHsVai0_7 = eoHsVai0_7
          end
          do
            eoHsVai0_2 = nil
          end
          do
            eoHsVai0_2 = eoHsVai0_1
          end
          do
            eoHsVai0_3 = 1
          end
          do
            eoHsVai0_4 = 200000
          end
          do
            eoHsVai0_5 = 1
          end
          do
            local _PrsMPcI8 = V8R6j5wo2e(eoHsVai0_3)
            local _hMaU4PJrQSZ = V8R6j5wo2e(eoHsVai0_4)
            local _Iu0HI2Ga2Df = V8R6j5wo2e(eoHsVai0_5)
            if _PrsMPcI8 == nil then _M8Mo61b("'for' initial value must be a number", 0) end
            if _hMaU4PJrQSZ == nil then _M8Mo61b("'for' limit must be a number", 0) end
            if _Iu0HI2Ga2Df == nil then _M8Mo61b("'for' step must be a number", 0) end
            if _Iu0HI2Ga2Df == 0 then _M8Mo61b("'for' step is zero", 0) end
            eoHsVai0_3 = _PrsMPcI8
            eoHsVai0_4 = _hMaU4PJrQSZ
            eoHsVai0_5 = _Iu0HI2Ga2Df
            if (_Iu0HI2Ga2Df > 0 and _PrsMPcI8 > _hMaU4PJrQSZ) or (_Iu0HI2Ga2Df < 0 and _PrsMPcI8 < _hMaU4PJrQSZ) then
              pc = _XMBUA2Za[44]
            else
              eoHsVai0_6 = _NOObrH29((_hMaU4PJrQSZ - _PrsMPcI8) / _Iu0HI2Ga2Df)
              pc = _XMBUA2Za[48]
            end
          end
        elseif pc == 119900 then
          do
            eoHsVai0_7 = nil
          end
          do
            eoHsVai0_7 = eoHsVai0_3
          end
          do
            eoHsVai0_8 = eoHsVai0_0
          end
          do
            eoHsVai0_9 = eoHsVai0_2
          end
          do
            eoHsVai0_10 = 1
          end
          do
            local _3KjNfJBi3 = eoHsVai0_8
            local _mqUvG5Lu = HL8xDZ[_3KjNfJBi3]
            if _mqUvG5Lu == nil then
              eoHsVai0_8 = _3KjNfJBi3(eoHsVai0_9, eoHsVai0_10)
            else
              eoHsVai0_8 = _Spn2Sy2(_mqUvG5Lu[1], _mqUvG5Lu[2], _SkQQfC7w8 + 1, _X5ui4h(_3KjNfJBi3), eoHsVai0_9, eoHsVai0_10)
            end
            ZpCmng = ZpCmng + 1
            if ZpCmng > _8TFiL1zneE[McUw2nkP] then TaR4rx() end
          end
          do
            eoHsVai0_2 = eoHsVai0_8
          end
          do
            local _aPaiw3sR = eoHsVai0_6
            if _aPaiw3sR > 0 then
              eoHsVai0_6 = _aPaiw3sR - 1
              eoHsVai0_3 = eoHsVai0_3 + eoHsVai0_5
              pc = _XMBUA2Za[80]
            else
              pc = _XMBUA2Za[84]
            end
          end
        elseif pc == 601030 then
          do
            eoHsVai0_3 = TniXXwppq[ylafbq[1]]
          end
          do
            eoHsVai0_4 = ylafbq[2]
          end
          do
            eoHsVai0_5 = eoHsVai0_2
          end
          do
            local _3KjNfJBi3 = eoHsVai0_3
            local _mqUvG5Lu = HL8xDZ[_3KjNfJBi3]
            if _mqUvG5Lu == nil then
              _3KjNfJBi3(eoHsVai0_4, eoHsVai0_5)
            else
              _Spn2Sy2(_mqUvG5Lu[1], _mqUvG5Lu[2], _SkQQfC7w8 + 1, _X5ui4h(_3KjNfJBi3), eoHsVai0_4, eoHsVai0_5)
            end
            ZpCmng = ZpCmng + 1
            if ZpCmng > _8TFiL1zneE[McUw2nkP] then TaR4rx() end
          end
          do
            return
          end
        else
          _8WQrJh5As()
        end
      end
    end
    return { run = _3HVpqpKSEXL }
  end

  HL8xDZ = {}
  _EguoOnh = function(ZdXdv7, fBHDutEy)
    local wr24h5iw
    wr24h5iw = function(...)
      return _Spn2Sy2(ZdXdv7, fBHDutEy, 1, _X5ui4h(wr24h5iw), ...)
    end
    HL8xDZ[wr24h5iw] = { ZdXdv7, fBHDutEy }
    return wr24h5iw
  end

  _Spn2Sy2 = function(_aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt, ...)
    if _D5x5QgA > _rG8OzOflI then _8WQrJh5As() end
    local _3HVpqpKSEXL = _EJISoh5GQ[_aho9WFux]
    if _3HVpqpKSEXL == nil then
      local EG8GdpK = w1LN1FB97A7[_aho9WFux]
      if EG8GdpK == nil then _8WQrJh5As() end
      _3HVpqpKSEXL = EG8GdpK(_aho9WFux)
      if _e2yDZiw(_3HVpqpKSEXL.run) ~= 'function' then _8WQrJh5As() end
      _EJISoh5GQ[_aho9WFux] = _3HVpqpKSEXL
    end
    return _3HVpqpKSEXL.run(_aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt, ...)
  end

  local _jB6Wtxp3
  _jB6Wtxp3 = function(...)
    return _Spn2Sy2(_nJnHUzZ[2], {}, 1, _X5ui4h(1), ...)
  end
  QzhVAyvvpg()
  return _jB6Wtxp3
end)()
return _Ux5OEEPeKN(...)
