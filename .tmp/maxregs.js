const fs=require('fs');
const {detect}=require('../src/language-detector');
const {parse}=require('../src/parser');
const {minify}=require('../src/minifier');
const {compile}=require('../src/compiler');
const {processMacros}=require('../src/macro-processor');
const {Rng,NameGen}=require('../src/utils');
const files=process.argv.slice(2);
for(const f of files){
  const source=fs.readFileSync(f,'latin1');
  const rng=new Rng(1); const names=new NameGen(rng);
  const chunk=parse(minify(source,{name:f}).source,{filename:f});
  const program=compile(processMacros(chunk,{rng,names,filename:f}),{filename:f});
  const mr=program.protos.map(p=>p.maxRegs);
  console.log(f, 'protos', mr.length, 'max', Math.max(...mr), 'over180', mr.filter(x=>x>180).length);
}
