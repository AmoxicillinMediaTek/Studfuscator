-- studfuscator | .gg/KKDyJPCvXz
local _6LXh7ZZcBry = (function()
  local _NOObrH29, xAzneVqpP3H, g6glQoPi84, _7xgEQH5BdcI, _X5ui4h, Chq1cX, taMFcG, _rG8OzOflI, _NGhHxAUzr, _EguoOnh = tonumber, type, error, pairs, select, tostring, unpack, getfenv, setmetatable, rawset
  local _2LajTNd, _piyqKp9Z, EgGpOMjv = string.byte, string.char, table.concat
  local _3HfYKH = math.floor
  local _J6GuJZGc = 16777216
  local al5Sagw = 1048576
  local NVfhAdQy = 20000
  local _4UJH58k = "\223\210\193\203\201\188\192\041\127\103\199\021\011\002\249\240\231\225\191\043\230\219\029\100\096\095\083\085\088"
  local _lMsWd8DOi7 = {8874424,3162003,12632925,6661465,14226798,5374962,15153254,8874424,9440833,949044,1875500,6661465}
  local _0dMgsdCqAWz = {{11778783,3047711,0},{8422805,2989501,0},{13580953,8419753,3081772},{11005055,12309375,0},{7985455,3018191,0}}
  local xEu6p26 = {41712,18923,5649,16905,116178,34314,119434,23222,64573,114434,6473,67868,65819,76492,117904,64971,3974,112826,106153,93196,99878,33240,70622,72132,101931,100299,37855,20929,24137,104942,43017,117107,65557,105980,42796,38142,14621,89336,89572,8146,99597,19182,73715,42730,49412,116757,99970,82037,32359,33640,48460,49815}
  local _mARsFBsBIlY = {4,1,3,2}
  local x6MajeWOA = {3,6,7,4,5,1,2,8}
  local Y2iLTFlIbP = {68,229,255,38,107,254,157,114,16,245,8,45,127,60,157,129}
  local _1YZe3Av, _mbQC1A = 557216, 957641
  if _1YZe3Av > _mbQC1A then _1YZe3Av = _1YZe3Av - _mbQC1A end
  local ad9plEhleL = {{{},0,{[1991048]={12179900,341970,1314262,3615093,4760231,12603152,8696381,10843887,4879886,7985455,12603152,8491199,11985593,16513138,11939380,12603152,205182,5784425,6866629,14358298,1828334,14691595,14171002,12543375,3147619,11998581,410364,7494787,8847987,3953925,1828334,14212837,14888260,13135621,11939380,10066530,8764775,6374190,14620148,12745686,4596149,68394,8043620,10036846,3953925,14538049,341970,5297610,3615093,4760231,12603152,8696381,15584748,14416321,7179149,12603152,410364,13434123,12278508,11939380,4846009,8538483,3903123,8029183,15164604,11602556,0,16629734,0,0},[2348208]={1828334,5242880,13050847,13727814,0,16683727,8422805,390473,4306703,7985455,12603152,0,13701146,14328103,7985455,1828334,13665685,13628213,12073145,15970910,16683727,8491199,9869812,165179,7179149,12603152,68394,16257103,2182890,7179149,1828334,13665685,14897567,12499732,15164604,1828334,10242528,176114,287104,6372843,1828334,13665685,4592591,11828097,14358298,12265451,281543,16629734,1491983,15164604,11602556,0,3903123,0,0,1656676,8491199,7700047,16719025,15164604,4596149,8422805,16091690,10494754,6372843,12603152,8422805,8832479,4749506,14358298},[1862637]={12603152,8491199,10343501,2875794,5566537,13922716,8491199,1353804,4693627,15164604,1398867,0,2889405,8273913,0,16683727,273576,16367835,2994198,13551992,12603152,136788,8213464,10765363,13551992,12603152,8422805,10365947,13108412,3953925,12603152,273576,9460081,287117,3147619,1828334,5311274,7446932,8707855,11133074,11998581,8833169,3649423,3075826,11939380,10066530,8764775,15921181,14620148,12745686,12603152,8559593,14731647,604310,6372843,12603152,273576,5152598,14500449,11939380,1828334,13870867,856054,10969468,3147619,14538049,410364,14679156,8847987,3953925}},42,{[631111]=1,[548522]=12,[365535]=18},{2348208,1862637,1991048},14,true}}
  local _tCNr18WQrJ, _Spn2Sy2 = {}, {}

  -- integrity seal
  local function AsaLQzhVAyv()
    local h = 89435
    for p = 1, #ad9plEhleL do
      local co = ad9plEhleL[p]
      local sh, ck = co[3], co[6]
      for c = 1, #ck do
        local arr = sh[ck[c]]
        for i = 1, #arr do h = (h * 31 + arr[i]) % 16777213 end
      end
    end
    for i = 1, #_4UJH58k do h = (h * 31 + _2LajTNd(_4UJH58k, i)) % 16777213 end
    for i = 1, #_lMsWd8DOi7 do h = (h * 31 + _lMsWd8DOi7[i]) % 16777213 end
    return h
  end

  local _e2yDZiw, fuLR16kz = 0, 1
  -- runtime guards
  local function gAhTaR4rx()
    local co = ad9plEhleL[1]
    local arr = co[3][co[6][1]]
    local s = 1
    local lim = 24
    if #arr < lim then lim = #arr end
    for i = 1, lim do
      local m = _0dMgsdCqAWz[(i - 1) % 5 + 1]
      s = (s * 17 + (((arr[i] * m[2]) % 16777216 - m[3]) % 16777216)) % 1000003
    end
    return s
  end
  local function _8TFiL1zneE()
    error("53,78,150,83,117,187,155,148,255,10,224,31,226,24,156,169", 0)
  end
  local function ZpCmng()
    if AsaLQzhVAyv() ~= 14582771 then _8TFiL1zneE() end
    local c = 0
    for k in _7xgEQH5BdcI(_tCNr18WQrJ) do c = c + 1 end
    if c ~= 1 then _8TFiL1zneE() end
    for i = 1, #ad9plEhleL do if xAzneVqpP3H(_tCNr18WQrJ[ad9plEhleL[i]]) ~= 'function' then _8TFiL1zneE() end end
    if #ad9plEhleL ~= 1 then _8TFiL1zneE() end
    if gAhTaR4rx() ~= 423394 then _8TFiL1zneE() end
    do local m = _0dMgsdCqAWz[1]
      if (m[1] * m[2]) % 16777216 ~= 1 then _8TFiL1zneE() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _8TFiL1zneE() end end
    do local m = _0dMgsdCqAWz[2]
      if (m[1] * m[2]) % 16777216 ~= 1 then _8TFiL1zneE() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _8TFiL1zneE() end end
    do local m = _0dMgsdCqAWz[3]
      if (m[1] * m[2]) % 16777216 ~= 1 then _8TFiL1zneE() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _8TFiL1zneE() end end
    do local m = _0dMgsdCqAWz[4]
      if (m[1] * m[2]) % 16777216 ~= 1 then _8TFiL1zneE() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _8TFiL1zneE() end end
    do local m = _0dMgsdCqAWz[5]
      if (m[1] * m[2]) % 16777216 ~= 1 then _8TFiL1zneE() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _8TFiL1zneE() end end
    if xAzneVqpP3H(_NOObrH29) ~= 'function' then _8TFiL1zneE() end
    if xAzneVqpP3H(_2LajTNd) ~= 'function' then _8TFiL1zneE() end
    if xAzneVqpP3H(EgGpOMjv) ~= 'function' then _8TFiL1zneE() end
    if xAzneVqpP3H(_3HfYKH) ~= 'function' then _8TFiL1zneE() end
    return true
  end
  local _Phx2MIuJW1 = { 109, 247, 978 }
  local function McUw2nkP()
    _e2yDZiw = 0
    fuLR16kz = fuLR16kz + 1
    if fuLR16kz > #_Phx2MIuJW1 then fuLR16kz = 1 end
    if AsaLQzhVAyv() ~= 14582771 then _8TFiL1zneE() end
    return _e2yDZiw
  end
  local function V8R6j5wo2e(d)
    if d > 20000 then _8TFiL1zneE() end
    return d
  end

  local _b7kGdm6 = { n = 0 }
  local function UEU8t1c1By(...) return { n = _X5ui4h('#', ...), ... } end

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
      if type(v)~='number' or v<0 or v>4294967295 or v~=math.floor(v) then _8TFiL1zneE() end
      p[#p+1]=string.char(math.floor(v/16777216)%256,math.floor(v/65536)%256,math.floor(v/256)%256,v%256)
    end
    a(#ad9plEhleL)
    for pi=1,#ad9plEhleL do
      local co=ad9plEhleL[pi]; local sh,ck=co[3],co[6]
      a(#ck)
      for ci=1,#ck do local key=ck[ci]; local ar=sh[key]; if type(ar)~='table' then _8TFiL1zneE() end; a(key); a(#ar); for wi=1,#ar do a(ar[wi]) end end
      a(co[7]); a(co[4])
      local bt=co[5]; local keys={}; for k in pairs(bt) do keys[#keys+1]=k end; table.sort(keys); a(#keys); for i=1,#keys do a(keys[i]); a(bt[keys[i]]) end
      local uv=co[1]; a(#uv); for i=1,#uv do a(uv[i][1]); a(uv[i][2]) end
      a(co[2]); a(co[8] and 1 or 0)
    end
    a(#_4UJH58k); for i=1,#_4UJH58k do a(string.byte(_4UJH58k,i)) end
    a(#_lMsWd8DOi7); for i=1,#_lMsWd8DOi7 do a(_lMsWd8DOi7[i]) end
    a(#_0dMgsdCqAWz); for i=1,#_0dMgsdCqAWz do for j=1,3 do a(_0dMgsdCqAWz[i][j]) end end
    a(#_mARsFBsBIlY); for i=1,#_mARsFBsBIlY do a(_mARsFBsBIlY[i]) end
    a(#xEu6p26); for i=1,#xEu6p26 do a(xEu6p26[i]) end
    a(#x6MajeWOA); for i=1,#x6MajeWOA do a(x6MajeWOA[i]) end
    a(1)
    a(#Y2iLTFlIbP); for i=1,#Y2iLTFlIbP do a(Y2iLTFlIbP[i]) end
    local dk={}; for i=1,#xEu6p26 do dk[i]=xEu6p26[i] end; table.sort(dk); a(#dk); for i=1,#dk do a(dk[i]) end
    return table.concat(p)
  end
  local AT_key="\012\062\072\026\104\227\064\037\171\203\047\222\139\025\148\211\136\133\133\017\038\162\232\169\146\155\062\193\178\232\117\037"
  local AT_expected="\168\173\241\035\239\124\246\125\181\063\011\164\109\093\039\073\207\158\185\246\049\213\125\081\175\032\196\060\072\132\174\198"
  -- VM_AUTHENTICATION_POINT
  local AT_data=AT_payload()
  local AT_ok,AT_actual=pcall(function() return AT_hmac(AT_key,AT_data) end)
  if not AT_ok or not AT_eq(AT_actual,AT_expected) then _8TFiL1zneE() end
  local AT_external=rawget(_G,'STUDFUSCATOR_VERIFY_HMAC')
  if AT_external~=nil then local AT_serviceOK,AT_accepted=pcall(AT_external,Y2iLTFlIbP,AT_data,AT_expected); if not AT_serviceOK or AT_accepted~=true then _8TFiL1zneE() end end

  local function _AfrNfeGE(_2e3UDblo7)
    local _ViVcBOsM8Wi = (_2e3UDblo7 - 1) * 4
    local kdLlVkfxqOL = (_lMsWd8DOi7[_ViVcBOsM8Wi + 1] * 11376543 % 16777216 - 13513031) % 16777216
    local QRE8iZEfRJ1 = (_lMsWd8DOi7[_ViVcBOsM8Wi + 2] * 11376543 % 16777216 - 13513031) % 16777216
    local aPJcc64xN9d = (_lMsWd8DOi7[_ViVcBOsM8Wi + 3] * 11376543 % 16777216 - 13513031) % 16777216
    local xkYuSTGZ2hu = (_lMsWd8DOi7[_ViVcBOsM8Wi + 4] * 11376543 % 16777216 - 13513031) % 16777216
    local m7u0A4Kr = 1 + aPJcc64xN9d % 11
    local _7YxtI1BenTo = {}
    local _8Akpby3X8sz = {}
    local uLHTrMtM3dW = 0
    for mysMNvpR = 1, QRE8iZEfRJ1 do
      uLHTrMtM3dW = uLHTrMtM3dW + 1
      _8Akpby3X8sz[uLHTrMtM3dW] = _piyqKp9Z((_2LajTNd(_4UJH58k, kdLlVkfxqOL + mysMNvpR) + mysMNvpR * m7u0A4Kr + aPJcc64xN9d) % 256)
      if uLHTrMtM3dW >= 128 or mysMNvpR == QRE8iZEfRJ1 then
        _7YxtI1BenTo[#_7YxtI1BenTo + 1] = EgGpOMjv(_8Akpby3X8sz)
        _8Akpby3X8sz = {}
        uLHTrMtM3dW = 0
      end
    end
    local _DSO4WI = EgGpOMjv(_7YxtI1BenTo)
    if xkYuSTGZ2hu == 1 then return _NOObrH29(_DSO4WI) end
    return _DSO4WI
  end
  local _N8EJISoh5GQ = _NGhHxAUzr({}, { __index = function(QdaLgTua, rkATRUNhWTq) local _LoZBUtWfl5d = _AfrNfeGE(rkATRUNhWTq) _EguoOnh(QdaLgTua, rkATRUNhWTq, _LoZBUtWfl5d) return _LoZBUtWfl5d end })

  local HL8xDZ, _yTdbOJylz3X, _0ZX35P2gga, _az3TPfLsf

  local function _8YDosyZp2(xsfADE9bo7h)
    local _A2BSDP, qHKQXz = xsfADE9bo7h[3], xsfADE9bo7h[6]
    local Yn4DLWhtnY5, rYhYbDqp59v = xsfADE9bo7h[7], xsfADE9bo7h[4]
    local kYlQOPoR = {}
    local _f7L2g6Q6x = 0
    for meBoraBfK = 1, #qHKQXz do
      local _3napo2BXd = _A2BSDP[qHKQXz[meBoraBfK]]
      local _XMBUA2Za = rYhYbDqp59v - (meBoraBfK - 1) * Yn4DLWhtnY5
      if _XMBUA2Za > Yn4DLWhtnY5 then _XMBUA2Za = Yn4DLWhtnY5 end
      for NBW7Ifhtr = 0, _XMBUA2Za - 1 do
        local _nFgAdb = NBW7Ifhtr * 5
        kYlQOPoR[_f7L2g6Q6x + 1] = (3018191 * _3napo2BXd[_nFgAdb + 5] % _J6GuJZGc - 0) % _J6GuJZGc
        kYlQOPoR[_f7L2g6Q6x + 2] = (2989501 * _3napo2BXd[_nFgAdb + 2] % _J6GuJZGc - 0) % _J6GuJZGc
        kYlQOPoR[_f7L2g6Q6x + 3] = (12309375 * _3napo2BXd[_nFgAdb + 4] % _J6GuJZGc - 0) % _J6GuJZGc
        kYlQOPoR[_f7L2g6Q6x + 4] = (8419753 * _3napo2BXd[_nFgAdb + 3] % _J6GuJZGc - 3081772) % _J6GuJZGc
        _f7L2g6Q6x = _f7L2g6Q6x + 4
      end
    end
    return kYlQOPoR
  end

  _tCNr18WQrJ[ad9plEhleL[1]] = function(_SrIJg0)
    local eoHsVai0 = _8YDosyZp2(_SrIJg0)
    local function _Iu0HI2Ga2Df(_D5x5QgA, _tYPOI6Oxt, dFKd8HOoce, _GtWHXJG5E, ...)
      local _SkQQfC7w8_0, _SkQQfC7w8_1, _SkQQfC7w8_2, _SkQQfC7w8_3, _SkQQfC7w8_4, _SkQQfC7w8_5, _SkQQfC7w8_6, _SkQQfC7w8_7, _SkQQfC7w8_8, _SkQQfC7w8_9, _SkQQfC7w8_10, _SkQQfC7w8_11, _SkQQfC7w8_12, _SkQQfC7w8_13, _SkQQfC7w8_14
      local TniXXwppq, DMuZVE4e, _KWrTMlr, _aho9WFux = _D5x5QgA, _tYPOI6Oxt, dFKd8HOoce, _GtWHXJG5E
      local KhcNdE = _b7kGdm6
      local _BlF8kfSfCdI = _b7kGdm6
      local KujdDJkI = _D5x5QgA[2]
      local _3HVpqpKSEXL = _X5ui4h('#', ...) - KujdDJkI
      if _3HVpqpKSEXL < 0 then _3HVpqpKSEXL = 0 end
      _BlF8kfSfCdI = { n = _3HVpqpKSEXL }
      for _HPGisLyl = 1, _3HVpqpKSEXL do _BlF8kfSfCdI[_HPGisLyl] = _X5ui4h(KujdDJkI + _HPGisLyl, ...) end
      local pc = 631111
      while true do
        if pc == 631111 then
          do
            _SkQQfC7w8_0 = 0
          end
          do
            _SkQQfC7w8_1 = nil
          end
          do
            _SkQQfC7w8_1 = _SkQQfC7w8_0
          end
          do
            _SkQQfC7w8_2 = 1
          end
          do
            _SkQQfC7w8_3 = nil
          end
          do
            _SkQQfC7w8_3 = _SkQQfC7w8_2
          end
          do
            _SkQQfC7w8_4 = 1
          end
          do
            _SkQQfC7w8_5 = 60000
          end
          do
            _SkQQfC7w8_6 = 1
          end
          do
            local _3KjNfJBi3 = _NOObrH29(_SkQQfC7w8_4)
            local _mqUvG5Lu = _NOObrH29(_SkQQfC7w8_5)
            local oUE0kC = _NOObrH29(_SkQQfC7w8_6)
            if _3KjNfJBi3 == nil then g6glQoPi84("'for' initial value must be a number", 0) end
            if _mqUvG5Lu == nil then g6glQoPi84("'for' limit must be a number", 0) end
            if oUE0kC == nil then g6glQoPi84("'for' step must be a number", 0) end
            if oUE0kC == 0 then g6glQoPi84("'for' step is zero", 0) end
            _SkQQfC7w8_4 = _3KjNfJBi3
            _SkQQfC7w8_5 = _mqUvG5Lu
            _SkQQfC7w8_6 = oUE0kC
            if (oUE0kC > 0 and _3KjNfJBi3 > _mqUvG5Lu) or (oUE0kC < 0 and _3KjNfJBi3 < _mqUvG5Lu) then
              pc = eoHsVai0[40]
            else
              _SkQQfC7w8_7 = _3HfYKH((_mqUvG5Lu - _3KjNfJBi3) / oUE0kC)
              pc = eoHsVai0[44]
            end
          end
        elseif pc == 548522 then
          do
            _SkQQfC7w8_4 = _aho9WFux[_N8EJISoh5GQ[3]]
          end
          do
            _SkQQfC7w8_5 = _N8EJISoh5GQ[1]
          end
          do
            _SkQQfC7w8_6 = _SkQQfC7w8_1
          end
          do
            _SkQQfC7w8_7 = _SkQQfC7w8_3
          end
          do
            local _aPaiw3sR = _SkQQfC7w8_4
            local ZdXdv7 = _0ZX35P2gga[_aPaiw3sR]
            if ZdXdv7 == nil then
              _aPaiw3sR(_SkQQfC7w8_5, _SkQQfC7w8_6, _SkQQfC7w8_7)
            else
              HL8xDZ(ZdXdv7[1], ZdXdv7[2], _KWrTMlr + 1, _rG8OzOflI(_aPaiw3sR), _SkQQfC7w8_5, _SkQQfC7w8_6, _SkQQfC7w8_7)
            end
            _e2yDZiw = _e2yDZiw + 1
            if _e2yDZiw > _Phx2MIuJW1[fuLR16kz] then McUw2nkP() end
          end
          do
            return
          end
        elseif pc == 365535 then
          while true do
            do
              _SkQQfC7w8_8 = nil
            end
            do
              _SkQQfC7w8_8 = _SkQQfC7w8_4
            end
            do
              _SkQQfC7w8_11 = _SkQQfC7w8_1
            end
            do
              _SkQQfC7w8_13 = _SkQQfC7w8_8
            end
            do
              _SkQQfC7w8_14 = 2
            end
            do
              _SkQQfC7w8_12 = _SkQQfC7w8_13 * _SkQQfC7w8_14
            end
            do
              _SkQQfC7w8_10 = _SkQQfC7w8_11 + _SkQQfC7w8_12
            end
            do
              _SkQQfC7w8_12 = _SkQQfC7w8_8
            end
            do
              _SkQQfC7w8_13 = 7
            end
            do
              _SkQQfC7w8_11 = _SkQQfC7w8_12 % _SkQQfC7w8_13
            end
            do
              _SkQQfC7w8_9 = _SkQQfC7w8_10 - _SkQQfC7w8_11
            end
            do
              _SkQQfC7w8_1 = _SkQQfC7w8_9
            end
            do
              _SkQQfC7w8_12 = _SkQQfC7w8_3
            end
            do
              _SkQQfC7w8_13 = 31
            end
            do
              _SkQQfC7w8_11 = _SkQQfC7w8_12 * _SkQQfC7w8_13
            end
            do
              _SkQQfC7w8_12 = 17
            end
            do
              _SkQQfC7w8_10 = _SkQQfC7w8_11 + _SkQQfC7w8_12
            end
            do
              _SkQQfC7w8_11 = _N8EJISoh5GQ[2]
            end
            do
              _SkQQfC7w8_9 = _SkQQfC7w8_10 % _SkQQfC7w8_11
            end
            do
              _SkQQfC7w8_3 = _SkQQfC7w8_9
            end
            local wr24h5iw = _SkQQfC7w8_7
            if wr24h5iw > 0 then
              _SkQQfC7w8_7 = wr24h5iw - 1
              _SkQQfC7w8_4 = _SkQQfC7w8_4 + _SkQQfC7w8_6
            else
              pc = 548522
              break
            end
          end
        else
          _8TFiL1zneE()
        end
      end
    end
    return { run = _Iu0HI2Ga2Df }
  end

  _0ZX35P2gga = {}
  _yTdbOJylz3X = function(EG8GdpK, vemY5q)
    local _fmfzIT8JXjn
    _fmfzIT8JXjn = function(...)
      return HL8xDZ(EG8GdpK, vemY5q, 1, _rG8OzOflI(_fmfzIT8JXjn), ...)
    end
    _0ZX35P2gga[_fmfzIT8JXjn] = { EG8GdpK, vemY5q }
    return _fmfzIT8JXjn
  end

  HL8xDZ = function(_D5x5QgA, _tYPOI6Oxt, dFKd8HOoce, _GtWHXJG5E, ...)
    if dFKd8HOoce > NVfhAdQy then _8TFiL1zneE() end
    local _Iu0HI2Ga2Df = _Spn2Sy2[_D5x5QgA]
    if _Iu0HI2Ga2Df == nil then
      local jcPndHZsY = _tCNr18WQrJ[_D5x5QgA]
      if jcPndHZsY == nil then _8TFiL1zneE() end
      _Iu0HI2Ga2Df = jcPndHZsY(_D5x5QgA)
      if xAzneVqpP3H(_Iu0HI2Ga2Df.run) ~= 'function' then _8TFiL1zneE() end
      _Spn2Sy2[_D5x5QgA] = _Iu0HI2Ga2Df
    end
    return _Iu0HI2Ga2Df.run(_D5x5QgA, _tYPOI6Oxt, dFKd8HOoce, _GtWHXJG5E, ...)
  end

  local AIqtMVg4u2
  AIqtMVg4u2 = function(...)
    return HL8xDZ(ad9plEhleL[1], {}, 1, _rG8OzOflI(1), ...)
  end
  ZpCmng()
  return AIqtMVg4u2
end)()
return _6LXh7ZZcBry(...)
