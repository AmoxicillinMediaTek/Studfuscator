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
const protos=program.protos;
function regOperands(c){const roles=OPS[c.op].roles;const vals=[c.a,c.b,c.c,c.d];const out=[];for(let k=0;k<4;k++)if(roles[k]==='R')out.push(vals[k]);return out;}
for(const proto of protos){
  const captured=new Set();
  for(const c of proto.code){if(c.op!=='CLOSURE')continue;const t=protos[c.b-1];if(!t||!t.upvals)continue;for(const u of t.upvals)if(u.kind==='local')captured.add(u.idx);}
  const boxLike=new Set(), bad=new Set();
  for(const c of proto.code){
    switch(c.op){
      case 'NEWBOX': case 'BOXARG': boxLike.add(c.a); break;
      case 'GETLOCAL': boxLike.add(c.b); bad.add(c.a); break;
      case 'SETLOCAL': boxLike.add(c.b); bad.add(c.a); break;
      default: for(const r of regOperands(c)) bad.add(r);
    }
  }
  console.log('boxLike',[...boxLike].sort((a,b)=>a-b),'bad',[...bad].sort((a,b)=>a-b),'captured',[...captured]);
}
