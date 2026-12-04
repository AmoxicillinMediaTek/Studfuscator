const fs=require('fs');
const {detect}=require('../src/language-detector');
const {parse}=require('../src/parser');
const {minify}=require('../src/minifier');
const {compile}=require('../src/compiler');
const {processMacros}=require('../src/macro-processor');
const {Rng,NameGen}=require('../src/utils');
const controlFlow=require('../src/control-flow');
const f=process.argv[2];
const source=fs.readFileSync(f,'latin1');
const rng=new Rng(1); const names=new NameGen(rng);
const chunk=parse(minify(source,{name:f}).source,{filename:f});
const program=compile(processMacros(chunk,{rng,names,filename:f}),{filename:f});
require('../src/bytecode-optimize').optimize(program.protos);
controlFlow.flatten(program.protos,rng);
program.protos.forEach((p,i)=>{
  console.log('--- proto',i,'maxRegs',p.maxRegs,'nparams',p.nparams,'vararg',p.isVararg,'blocks',p.blocks);
  p.code.forEach((c,j)=>console.log(j,c.op,c.a,c.b,c.c,c.d));
});
