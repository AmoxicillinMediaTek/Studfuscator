const fs=require('fs');
const {detect}=require('../src/language-detector');
const {parse}=require('../src/parser');
const {minify}=require('../src/minifier');
const {compile}=require('../src/compiler');
const {processMacros}=require('../src/macro-processor');
const {Rng,NameGen}=require('../src/utils');
const {OPS}=require('../src/bytecode');
const f=process.argv[2];
const source=fs.readFileSync(f,'latin1');
const rng=new Rng(1); const names=new NameGen(rng);
const chunk=parse(minify(source,{name:f}).source,{filename:f});
const program=compile(processMacros(chunk,{rng,names,filename:f}),{filename:f});
const proto=program.protos[0];
function regOperands(c){const roles=OPS[c.op].roles;const vals=[c.a,c.b,c.c,c.d];const out=[];for(let k=0;k<4;k++)if(roles[k]==='R')out.push(vals[k]);return out;}
for(const c of proto.code){
  const op=c.op;
  let marks=[];
  if(op==='NEWBOX'||op==='BOXARG'){}
  else if(op==='GETLOCAL') marks=[c.a];
  else if(op==='SETLOCAL') marks=[c.a];
  else marks=regOperands(c);
  if(marks.includes(3)) console.log('marks 3:',JSON.stringify(c));
}
