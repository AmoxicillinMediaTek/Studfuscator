local path = arg[1]
local t0=os.clock(); local chunk=assert(loadfile(path)); local t1=os.clock(); local ok,err=pcall(chunk); local t2=os.clock()
print(string.format("load=%.4f run=%.4f ok=%s err=%s",t1-t0,t2-t1,tostring(ok),tostring(err)))
