import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const {CircuitEngine}=await import(pathToFileURL(resolve(process.argv[2] || '.','src/simulations/subjects/physics/electricity/circuits/CircuitUtils.js')));
const cases=[];
for(const [kind,voltage,t] of [['battery',9,0],['battery',0,0],['battery',-2,0],['ac_source',10,.25],['ac_source',10,.75],['ac_source',0,.25]])for(const resistance of [1000,100]){
 const parts=[{id:'b',type:kind,props:{voltage,frequency:1}},{id:'r',type:'resistor',props:{resistance}},{id:'g',type:'ground',props:{}}];
 const wires=[['b','left','r','left'],['b','right','r','right'],['b','right','g','left']].map(([fromComponent,fromTerminal,toComponent,toTerminal])=>({fromComponent,fromTerminal,toComponent,toTerminal}));
 const {components:{b,r}}=new CircuitEngine().solve(parts,wires,t);
 const V=kind==='battery'?voltage:voltage*Math.sin(2*Math.PI*t),expected=V/(resistance+1);
 const error=Math.max(Math.abs(b.current+r.current),Math.abs(b.current-expected),Math.abs(r.voltageDrop+resistance*expected));
 cases.push({kind,voltage,t,resistance,expected,currentSource:b.current,currentLoad:r.current,kcl:b.current+r.current,error,pass:error<1e-9});
}
console.log(JSON.stringify(cases,null,2));process.exitCode=+cases.some(x=>!x.pass);
// Two unequal loads on one battery. Both see the same potential difference.
const parts = [
  {id:"b",type:"battery",props:{voltage:9}},
  {id:"r1",type:"resistor",props:{resistance:100}},
  {id:"r2",type:"resistor",props:{resistance:200}},
  {id:"g",type:"ground",props:{}}
];
const wires = ["r1","r2"].flatMap(toComponent => ["left","right"].map(fromTerminal =>
  ({fromComponent:"b",fromTerminal,toComponent,toTerminal:fromTerminal})));
wires.push({fromComponent:"b",fromTerminal:"right",toComponent:"g",toTerminal:"left"});
const {components:{b,r1,r2}} = new CircuitEngine().solve(parts,wires,0);
const voltage=9/(1+1/100+1/200);
const tolerance=1e-9;
if (![b.current+r1.current+r2.current,r1.current+voltage/100,r2.current+voltage/200,
      b.current-(9-voltage)].every(x=>Math.abs(x)<tolerance))
  throw new Error("Norton convention or parallel-load conservation failed");
