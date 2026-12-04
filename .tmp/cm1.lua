-- studfuscator | .gg/KKDyJPCvXz
local _QHXQcPx84d = (function()
  local fuLR16kz, _Phx2MIuJW1, _jB6Wtxp3, _e2yDZiw, _M8Mo61b, _6LXh7ZZcBry, AIqtMVg4u2, g6glQoPi84, _EJISoh5GQ, _AfrNfeGE = tonumber, type, error, pairs, select, tostring, unpack, getfenv, setmetatable, rawset
  local V8R6j5wo2e, _X5ui4h, xAzneVqpP3H = string.byte, string.char, table.concat
  local _7xgEQH5BdcI = math.floor
  local HL8xDZ = 16777216
  local Chq1cX = 1048576
  local taMFcG = 20000
  local _nJnHUzZ = "\127\112\248\071\124\054\199\193\176\173\171\117\041\127\103\111\094\104\102\089\093"
  local UB37gck1u9 = {6640892,9655823,9088635,7953262,13060945,6640892,6712289,7953262}
  local ESrJaPad9p = {{16512939,7817987,0},{1006137,3437577,2818891},{6706221,12000165,8359747},{9769337,13994185,0},{8422805,2989501,0}}
  local _DOi7VO0dM = {17224,51278,110448,114624,17132,19111,92316,96286,19749,41712,18923,5649,16905,116178,34314,119434,23222,64573,114434,6473,67868,65819,76492,117904,64971,3974,112826,106153,93196,99878,33240,70622,72132,101931,100299,37855,20929,24137,104942,43017,117107,65557,105980,42796,38142,14621,89336,89572,8146,99597,19182,73715}
  local _rG8OzOflI = {3,1,4,2}
  local _piyqKp9Z = {3,4,1,6,5,2,8,7}
  local al5Sagw = {123,184,50,146,216,46,191,160,20,23,231,129,207,251,222,142}
  local NVfhAdQy, _mARsFBsBIlY = 771925, 509987
  if NVfhAdQy > _mARsFBsBIlY then NVfhAdQy = NVfhAdQy - _mARsFBsBIlY end
  local _PvAOeYo = {{12,{},{[3609219]={11495704,10218363,6108902,2761458,839374,11460422,6864959,12405990,12530795,2299687,3053482,2169267,15237576,0,0},[1138545]={3489744,2169267,15699752,0,3077709,13945937,4181541,8881326,9769337,2393162,11495704,3175404,11001558,0,11634611,2254756,11606451,5119509,9769337,2235129,11495704,3175404,12468376,9769337,2768798,3489744,4181541,2862758,2761458,507840,11495704,3175404,13616431,2761458,11173564,2254756,12612588,6441744,12530795,13311411,2254756,13077747,12102048,5522916,1910183,2254756,12612588,16358372,15292253,14515760,832332,14115232,15237576,12530795,990696,3053482,2169267,12405990,0,0},[2485892]={271451,3175404,9721637,12530795,12714112,4394522,4181541,7516262,5522916,717419,11495704,4181541,14643876,15292253,281543,15758330,4181541,2108103,12530795,136788,5276881,2169267,2888162,0,6571570,3489744,9212226,13598585,1276495,7878107,11495704,5187678,13056932,1276495,12941415,11495704,4181541,1145196,4037953,2237417,11495704,2169267,1728450,13807290,11353558,11495704,9212226,9527272,6799411,10695333,15758330,3175404,8814324,13807290,8764775,1468996,11224500,7501455,11045832,341970}},{1138545,2485892,3609219},{[371584]=1,[274085]=13,[606971]=18},27,true,0},{12,{},{[880020]={11495704,2169267,9469123,0,8610769,11495704,2169267,12095362,9769337,6966420,5276881,3175404,9918448,9769337,14287727,5276881,2169267,7248559,0,253893}},{880020},{[17787]=1,[895443]=4},4,false,1}}
  local _dCqAWzPT, PfLsfVM = {}, {}

  -- integrity seal
  local function w1LN1FB97A7()
    local h = 753573
    for p = 1, #_PvAOeYo do
      local co = _PvAOeYo[p]
      local sh, ck = co[3], co[4]
      for c = 1, #ck do
        local arr = sh[ck[c]]
        for i = 1, #arr do h = (h * 31 + arr[i]) % 16777213 end
      end
    end
    for i = 1, #_nJnHUzZ do h = (h * 31 + V8R6j5wo2e(_nJnHUzZ, i)) % 16777213 end
    for i = 1, #UB37gck1u9 do h = (h * 31 + UB37gck1u9[i]) % 16777213 end
    return h
  end

  local _8TFiL1zneE, ZpCmng = 0, 1
  -- runtime guards
  local function mJKvmDnxE()
    local co = _PvAOeYo[1]
    local arr = co[3][co[4][1]]
    local s = 1
    local lim = 24
    if #arr < lim then lim = #arr end
    for i = 1, lim do
      local m = ESrJaPad9p[(i - 1) % 5 + 1]
      s = (s * 17 + (((arr[i] * m[2]) % 16777216 - m[3]) % 16777216)) % 1000003
    end
    return s
  end
  local function _p26gctCN()
    error("216,67,44,174,97,101,113,210,149,135,114,70,197,106,47,131", 0)
  end
  local function _8WQrJh5As()
    if w1LN1FB97A7() ~= 1855613 then _p26gctCN() end
    local c = 0
    for k in _e2yDZiw(_dCqAWzPT) do c = c + 1 end
    if c ~= 2 then _p26gctCN() end
    for i = 1, #_PvAOeYo do if _Phx2MIuJW1(_dCqAWzPT[_PvAOeYo[i]]) ~= 'function' then _p26gctCN() end end
    if #_PvAOeYo ~= 2 then _p26gctCN() end
    if mJKvmDnxE() ~= 875218 then _p26gctCN() end
    do local m = ESrJaPad9p[1]
      if (m[1] * m[2]) % 16777216 ~= 1 then _p26gctCN() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _p26gctCN() end end
    do local m = ESrJaPad9p[2]
      if (m[1] * m[2]) % 16777216 ~= 1 then _p26gctCN() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _p26gctCN() end end
    do local m = ESrJaPad9p[3]
      if (m[1] * m[2]) % 16777216 ~= 1 then _p26gctCN() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _p26gctCN() end end
    do local m = ESrJaPad9p[4]
      if (m[1] * m[2]) % 16777216 ~= 1 then _p26gctCN() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _p26gctCN() end end
    do local m = ESrJaPad9p[5]
      if (m[1] * m[2]) % 16777216 ~= 1 then _p26gctCN() end
      if m[1] < 1 or m[3] < 0 or m[3] >= 16777216 then _p26gctCN() end end
    if _Phx2MIuJW1(fuLR16kz) ~= 'function' then _p26gctCN() end
    if _Phx2MIuJW1(V8R6j5wo2e) ~= 'function' then _p26gctCN() end
    if _Phx2MIuJW1(xAzneVqpP3H) ~= 'function' then _p26gctCN() end
    if _Phx2MIuJW1(_7xgEQH5BdcI) ~= 'function' then _p26gctCN() end
    return true
  end
  local TaR4rx = { 190, 277, 644 }
  local function QzhVAyvvpg()
    _8TFiL1zneE = 0
    ZpCmng = ZpCmng + 1
    if ZpCmng > #TaR4rx then ZpCmng = 1 end
    if w1LN1FB97A7() ~= 1855613 then _p26gctCN() end
    return _8TFiL1zneE
  end
  local function McUw2nkP(d)
    if d > 20000 then _p26gctCN() end
    return d
  end

  local _MajeWOAgpY2 = { n = 0 }
  local function _Spn2Sy2(...) return { n = _M8Mo61b('#', ...), ... } end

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
      if type(v)~='number' or v<0 or v>4294967295 or v~=math.floor(v) then _p26gctCN() end
      p[#p+1]=string.char(math.floor(v/16777216)%256,math.floor(v/65536)%256,math.floor(v/256)%256,v%256)
    end
    a(#_PvAOeYo)
    for pi=1,#_PvAOeYo do
      local co=_PvAOeYo[pi]; local sh,ck=co[3],co[4]
      a(#ck)
      for ci=1,#ck do local key=ck[ci]; local ar=sh[key]; if type(ar)~='table' then _p26gctCN() end; a(key); a(#ar); for wi=1,#ar do a(ar[wi]) end end
      a(co[1]); a(co[6])
      local bt=co[5]; local keys={}; for k in pairs(bt) do keys[#keys+1]=k end; table.sort(keys); a(#keys); for i=1,#keys do a(keys[i]); a(bt[keys[i]]) end
      local uv=co[2]; a(#uv); for i=1,#uv do a(uv[i][1]); a(uv[i][2]) end
      a(co[8]); a(co[7] and 1 or 0)
    end
    a(#_nJnHUzZ); for i=1,#_nJnHUzZ do a(string.byte(_nJnHUzZ,i)) end
    a(#UB37gck1u9); for i=1,#UB37gck1u9 do a(UB37gck1u9[i]) end
    a(#ESrJaPad9p); for i=1,#ESrJaPad9p do for j=1,3 do a(ESrJaPad9p[i][j]) end end
    a(#_rG8OzOflI); for i=1,#_rG8OzOflI do a(_rG8OzOflI[i]) end
    a(#_DOi7VO0dM); for i=1,#_DOi7VO0dM do a(_DOi7VO0dM[i]) end
    a(#_piyqKp9Z); for i=1,#_piyqKp9Z do a(_piyqKp9Z[i]) end
    a(1)
    a(#al5Sagw); for i=1,#al5Sagw do a(al5Sagw[i]) end
    local dk={}; for i=1,#_DOi7VO0dM do dk[i]=_DOi7VO0dM[i] end; table.sort(dk); a(#dk); for i=1,#dk do a(dk[i]) end
    return table.concat(p)
  end
  local AT_key="\062\011\110\169\135\153\134\046\038\158\233\016\215\239\041\104\197\199\240\150\068\229\255\038\107\254\157\114\016\245\008\045"
  local AT_expected="\168\198\081\208\097\165\161\090\146\177\184\222\183\149\224\176\025\001\055\101\192\109\093\163\214\011\058\222\047\067\185\229"
  -- VM_AUTHENTICATION_POINT
  local AT_data=AT_payload()
  local AT_ok,AT_actual=pcall(function() return AT_hmac(AT_key,AT_data) end)
  if not AT_ok or not AT_eq(AT_actual,AT_expected) then _p26gctCN() end
  local AT_external=rawget(_G,'STUDFUSCATOR_VERIFY_HMAC')
  if AT_external~=nil then local AT_serviceOK,AT_accepted=pcall(AT_external,al5Sagw,AT_data,AT_expected); if not AT_serviceOK or AT_accepted~=true then _p26gctCN() end end

  local function ylafbq(TFlIbPjL1Y)
    local _3AvWombQC1A = (TFlIbPjL1Y - 1) * 4
    local _5ob7kGdm65 = (UB37gck1u9[_3AvWombQC1A + 1] * 5115621 % 16777216 - 1232230) % 16777216
    local _e3UDblo79 = (UB37gck1u9[_3AvWombQC1A + 2] * 5115621 % 16777216 - 1232230) % 16777216
    local iVcBOsM8Wi = (UB37gck1u9[_3AvWombQC1A + 3] * 5115621 % 16777216 - 1232230) % 16777216
    local kdLlVkfxqOL = (UB37gck1u9[_3AvWombQC1A + 4] * 5115621 % 16777216 - 1232230) % 16777216
    local QRE8iZEfRJ1 = 1 + iVcBOsM8Wi % 11
    local aPJcc64xN9d = {}
    local xkYuSTGZ2hu = {}
    local m7u0A4Kr = 0
    for _7YxtI1BenTo = 1, _e3UDblo79 do
      m7u0A4Kr = m7u0A4Kr + 1
      xkYuSTGZ2hu[m7u0A4Kr] = _X5ui4h((V8R6j5wo2e(_nJnHUzZ, _5ob7kGdm65 + _7YxtI1BenTo) + _7YxtI1BenTo * QRE8iZEfRJ1 + iVcBOsM8Wi) % 256)
      if m7u0A4Kr >= 128 or _7YxtI1BenTo == _e3UDblo79 then
        aPJcc64xN9d[#aPJcc64xN9d + 1] = xAzneVqpP3H(xkYuSTGZ2hu)
        xkYuSTGZ2hu = {}
        m7u0A4Kr = 0
      end
    end
    local _8Akpby3X8sz = xAzneVqpP3H(aPJcc64xN9d)
    if kdLlVkfxqOL == 1 then return fuLR16kz(_8Akpby3X8sz) end
    return _8Akpby3X8sz
  end
  local _7kdBSSHPGi = _EJISoh5GQ({}, { __index = function(uLHTrMtM3dW, mysMNvpR) local _DSO4WI = ylafbq(mysMNvpR) _AfrNfeGE(uLHTrMtM3dW, mysMNvpR, _DSO4WI) return _DSO4WI end })

  local _t8lwDIPud, _NGhHxAUzr, _EguoOnh, _Gs5sCT9j6

  local function QdaLgTua(rkATRUNhWTq)
    local _LoZBUtWfl5d, _8YDosyZp2 = rkATRUNhWTq[3], rkATRUNhWTq[4]
    local xsfADE9bo7h, _A2BSDP = rkATRUNhWTq[1], rkATRUNhWTq[6]
    local qHKQXz = {}
    local Yn4DLWhtnY5 = 0
    for rYhYbDqp59v = 1, #_8YDosyZp2 do
      local kYlQOPoR = _LoZBUtWfl5d[_8YDosyZp2[rYhYbDqp59v]]
      local _f7L2g6Q6x = _A2BSDP - (rYhYbDqp59v - 1) * xsfADE9bo7h
      if _f7L2g6Q6x > xsfADE9bo7h then _f7L2g6Q6x = xsfADE9bo7h end
      for meBoraBfK = 0, _f7L2g6Q6x - 1 do
        local _3napo2BXd = meBoraBfK * 5
        qHKQXz[Yn4DLWhtnY5 + 1] = (13994185 * kYlQOPoR[_3napo2BXd + 4] % HL8xDZ - 0) % HL8xDZ
        qHKQXz[Yn4DLWhtnY5 + 2] = (3437577 * kYlQOPoR[_3napo2BXd + 2] % HL8xDZ - 2818891) % HL8xDZ
        qHKQXz[Yn4DLWhtnY5 + 3] = (2989501 * kYlQOPoR[_3napo2BXd + 5] % HL8xDZ - 0) % HL8xDZ
        qHKQXz[Yn4DLWhtnY5 + 4] = (12000165 * kYlQOPoR[_3napo2BXd + 3] % HL8xDZ - 8359747) % HL8xDZ
        Yn4DLWhtnY5 = Yn4DLWhtnY5 + 4
      end
    end
    return qHKQXz
  end

  _dCqAWzPT[_PvAOeYo[1]] = function(NBW7Ifhtr)
    local _XMBUA2Za = QdaLgTua(NBW7Ifhtr)
    local function _3HVpqpKSEXL(_aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt, ...)
      local eoHsVai0_0, eoHsVai0_1, eoHsVai0_2, eoHsVai0_3, eoHsVai0_4, eoHsVai0_5, eoHsVai0_6, eoHsVai0_7, eoHsVai0_8, eoHsVai0_9, eoHsVai0_10, eoHsVai0_11
      local _SrIJg0, _jTbUBj1bdT, _SkQQfC7w8, TniXXwppq = _aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt
      local DMuZVE4e = _MajeWOAgpY2
      local _KWrTMlr = _MajeWOAgpY2
      local siIchNY = _aho9WFux[8]
      local _GtWHXJG5E = _M8Mo61b('#', ...) - siIchNY
      if _GtWHXJG5E < 0 then _GtWHXJG5E = 0 end
      _KWrTMlr = { n = _GtWHXJG5E }
      for _3HfYKH = 1, _GtWHXJG5E do _KWrTMlr[_3HfYKH] = _M8Mo61b(siIchNY + _3HfYKH, ...) end
      local pc = 371584
      while true do
        if pc == 371584 then
          do
            eoHsVai0_0 = nil
          end
          do
            eoHsVai0_1 = _NGhHxAUzr(_PvAOeYo[2], {})
          end
          do
            eoHsVai0_0 = eoHsVai0_1
          end
          do
            eoHsVai0_1 = 0
          end
          do
            eoHsVai0_1 = eoHsVai0_1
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
            local _PrsMPcI8 = fuLR16kz(eoHsVai0_3)
            local _hMaU4PJrQSZ = fuLR16kz(eoHsVai0_4)
            local _Iu0HI2Ga2Df = fuLR16kz(eoHsVai0_5)
            if _PrsMPcI8 == nil then _jB6Wtxp3("'for' initial value must be a number", 0) end
            if _hMaU4PJrQSZ == nil then _jB6Wtxp3("'for' limit must be a number", 0) end
            if _Iu0HI2Ga2Df == nil then _jB6Wtxp3("'for' step must be a number", 0) end
            if _Iu0HI2Ga2Df == 0 then _jB6Wtxp3("'for' step is zero", 0) end
            eoHsVai0_3 = _PrsMPcI8
            eoHsVai0_4 = _hMaU4PJrQSZ
            eoHsVai0_5 = _Iu0HI2Ga2Df
            if (_Iu0HI2Ga2Df > 0 and _PrsMPcI8 > _hMaU4PJrQSZ) or (_Iu0HI2Ga2Df < 0 and _PrsMPcI8 < _hMaU4PJrQSZ) then
              pc = _XMBUA2Za[44]
            else
              eoHsVai0_6 = _7xgEQH5BdcI((_hMaU4PJrQSZ - _PrsMPcI8) / _Iu0HI2Ga2Df)
              pc = _XMBUA2Za[48]
            end
          end
        elseif pc == 274085 then
          do
            eoHsVai0_3 = TniXXwppq[_7kdBSSHPGi[1]]
          end
          do
            eoHsVai0_4 = _7kdBSSHPGi[2]
          end
          do
            eoHsVai0_5 = eoHsVai0_2
          end
          do
            local _3KjNfJBi3 = eoHsVai0_3
            local _mqUvG5Lu = _EguoOnh[_3KjNfJBi3]
            if _mqUvG5Lu == nil then
              _3KjNfJBi3(eoHsVai0_4, eoHsVai0_5)
            else
              _t8lwDIPud(_mqUvG5Lu[1], _mqUvG5Lu[2], _SkQQfC7w8 + 1, g6glQoPi84(_3KjNfJBi3), eoHsVai0_4, eoHsVai0_5)
            end
            _8TFiL1zneE = _8TFiL1zneE + 1
            if _8TFiL1zneE > TaR4rx[ZpCmng] then QzhVAyvvpg() end
          end
          do
            return
          end
        elseif pc == 606971 then
          do
            eoHsVai0_7 = nil
          end
          do
            eoHsVai0_7 = eoHsVai0_3
          end
          do
            eoHsVai0_9 = eoHsVai0_2
          end
          do
            eoHsVai0_10 = eoHsVai0_0
          end
          do
            eoHsVai0_11 = eoHsVai0_7
          end
          do
            local _3KjNfJBi3 = eoHsVai0_10
            local _mqUvG5Lu = _EguoOnh[_3KjNfJBi3]
            if _mqUvG5Lu == nil then
              eoHsVai0_10 = _3KjNfJBi3(eoHsVai0_11)
            else
              eoHsVai0_10 = _t8lwDIPud(_mqUvG5Lu[1], _mqUvG5Lu[2], _SkQQfC7w8 + 1, g6glQoPi84(_3KjNfJBi3), eoHsVai0_11)
            end
            _8TFiL1zneE = _8TFiL1zneE + 1
            if _8TFiL1zneE > TaR4rx[ZpCmng] then QzhVAyvvpg() end
          end
          do
            eoHsVai0_8 = eoHsVai0_9 + eoHsVai0_10
          end
          do
            eoHsVai0_2 = eoHsVai0_8
          end
          do
            local _aPaiw3sR = eoHsVai0_6
            if _aPaiw3sR > 0 then
              eoHsVai0_6 = _aPaiw3sR - 1
              eoHsVai0_3 = eoHsVai0_3 + eoHsVai0_5
              pc = _XMBUA2Za[104]
            else
              pc = _XMBUA2Za[108]
            end
          end
        else
          _p26gctCN()
        end
      end
    end
    return { run = _3HVpqpKSEXL }
  end
  _dCqAWzPT[_PvAOeYo[2]] = function(NBW7Ifhtr)
    local _XMBUA2Za = QdaLgTua(NBW7Ifhtr)
    local function _3HVpqpKSEXL(_aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt, ...)
      local eoHsVai0_0 = ...
      local eoHsVai0_1
      local _SrIJg0, _jTbUBj1bdT, _SkQQfC7w8, TniXXwppq = _aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt
      local DMuZVE4e = _MajeWOAgpY2
      do
        eoHsVai0_0 = eoHsVai0_0
      end
      do
        eoHsVai0_1 = eoHsVai0_0
      end
      do
        return eoHsVai0_1
      end
    end
    return { run = _3HVpqpKSEXL }
  end

  _EguoOnh = {}
  _NGhHxAUzr = function(ZdXdv7, fBHDutEy)
    local wr24h5iw
    wr24h5iw = function(...)
      return _t8lwDIPud(ZdXdv7, fBHDutEy, 1, g6glQoPi84(wr24h5iw), ...)
    end
    _EguoOnh[wr24h5iw] = { ZdXdv7, fBHDutEy }
    return wr24h5iw
  end

  _t8lwDIPud = function(_aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt, ...)
    if _D5x5QgA > taMFcG then _p26gctCN() end
    local _3HVpqpKSEXL = PfLsfVM[_aho9WFux]
    if _3HVpqpKSEXL == nil then
      local EG8GdpK = _dCqAWzPT[_aho9WFux]
      if EG8GdpK == nil then _p26gctCN() end
      _3HVpqpKSEXL = EG8GdpK(_aho9WFux)
      if _Phx2MIuJW1(_3HVpqpKSEXL.run) ~= 'function' then _p26gctCN() end
      PfLsfVM[_aho9WFux] = _3HVpqpKSEXL
    end
    return _3HVpqpKSEXL.run(_aho9WFux, KhcNdE, _D5x5QgA, _tYPOI6Oxt, ...)
  end

  local _Ux5OEEPeKN
  _Ux5OEEPeKN = function(...)
    return _t8lwDIPud(_PvAOeYo[1], {}, 1, g6glQoPi84(1), ...)
  end
  _8WQrJh5As()
  return _Ux5OEEPeKN
end)()
return _QHXQcPx84d(...)
