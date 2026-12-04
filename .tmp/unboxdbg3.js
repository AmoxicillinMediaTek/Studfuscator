const fs=require('fs');
const {detect}=require('../src/language-detector');
const {parse}=require('../src/parser');
const {minify}=require('../src/minifier');
const {compile}=require('../src/compiler');
const {processMacros}=require('../src/macro-processor');
const {Rng,NameGen}=require('../src/utils');
const f=process.argv[2];
const source=fs.readFileSync(f,'latin1');
const rng=new Rng(1); const names=new NameGen(rng);
const chunk=parse(minify(source,{name:f}).source,{filename:f});
const program=compile(processMacros(chunk,{rng,names,filename:f}),{filename:f});
const protos=program.protos;
protos.forEach((p,i)=>{
  console.log('proto',i,'upvals',JSON.stringify(p.upvals));
  p.code.forEach((c,j)=>{ if(c.op==='CLOSURE'||c.op==='NEWBOX'||c.op==='BOXARG'||c.op==='GETLOCAL'||c.op==='SETLOCAL'||c.op==='GETUP'||c.op==='SETUP') console.log(' ',j,c.op,c.a,c.b,c.c,c.d); });
});
