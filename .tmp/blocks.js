const fs=require('fs');
const {detect}=require('../src/language-detector');
const {parse}=require('../src/parser');
const {minify}=require('../src/minifier');
const {compile}=require('../src/compiler');
const {processMacros}=require('../src/macro-processor');
const {Rng,NameGen}=require('../src/utils');
const controlFlow=require('../src/control-flow');
for(const f of process.argv.slice(2)){
  const source=fs.readFileSync(f,'latin1');
  const rng=new Rng(1); const names=new NameGen(rng);
  const chunk=parse(minify(source,{name:f}).source,{filename:f});
  const program=compile(processMacros(chunk,{rng,names,filename:f}),{filename:f});
  controlFlow.flatten(program.protos,rng);
  const counts=program.protos.map(p=>p.blocks);
  console.log(f, 'protos', counts.length, 'maxblocks', Math.max(...counts), 'blocks', counts.join(','));
}
