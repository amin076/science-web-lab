import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createServer} from 'vite';
import api from '../../functions/api/services/simulationService.js';
import {listSimulationProfiles} from '../../functions/mcp/simulationRegistry.mjs';
import {listSimulationControlAdapters} from '../../functions/control/adapterRegistry.mjs';
import {loadProfiles,verifyCatalog} from '../science-contracts/validate.mjs';
import {evaluate,samplesFor} from '../../src/platform/lab/checks.js';
const read=f=>readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const json=f=>JSON.parse(read(f));
const html='physics.mechanics.html-reference-projectile';
const hold='physics.mechanics.gearbox-differential-3d';
const profiles=json('src/platform/lab/activities.json');
const catalog=json('functions/api/data/platformCatalog.generated.json');
const {verified}=verifyCatalog(catalog,loadProfiles(),json('science-contracts/legacy.json'),[]);
const ids=catalog.map(p=>p.id).sort();
const match=(given,expected,info)=>assert.deepEqual([...given].sort(),[...expected].sort(),info);
match(new Set(ids),ids,'Duplicate catalog ID');
match(Object.keys(profiles),[...ids,html],'Activities must cover the catalog and the standalone reference exactly');
const refs=new Map();
for(const [file,re] of [
  ['registry/index.js',/"([^"]+)"\s*:\s*lazyWithRetry\(\s*\(\)\s*=>\s*import\(\s*["']@\/simulations\/subjects\/([^"']+)/g],
  ['definitions/generated.js',/"id":"([^"]+)"[^\n]*?load:\s*\(\)\s*=>\s*import\(["']@\/simulations\/subjects\/([^"']+)/g]
]) {
  for(const [,id,dir] of read('src/simulations/'+file).matchAll(re)) {
    assert(!refs.has(id),'Two loaders for '+id);
    const path='src/simulations/subjects/'+dir;
    const entries=['','.jsx','.js','/index.jsx','/index.js','.tsx','/index.tsx'].map(s=>path+s)
      .filter(p=>/\.[jt]sx?$/.test(p)&&existsSync(p));
    assert.equal(entries.length,1,'Missing or ambiguous entry for '+id+' '+path);
    refs.set(id,entries[0]);
  }
}
match(refs.keys(),ids,'Missing or unregistered lazy loader');
const server=await createServer({configFile:'vite.config.js',appType:'custom',logLevel:'error',
  server:{middlewareMode:true,watch:null},optimizeDeps:{noDiscovery:true}});
try{
  const registry=(await server.ssrLoadModule('/src/simulations/registry/index.js')).simulationRegistry;
  match(Object.keys(registry),ids,'Web registry drift');
  const web=(await server.ssrLoadModule('/src/platform/services/PlatformCatalogService.js')).getPlatformCatalog();
  match(web.map(v=>v.id),ids,'Browser/API drift');
}finally{await server.close()}
const exposed=api.listSimulations(), mcp=listSimulationProfiles(), adapters=listSimulationControlAdapters();
match(exposed.map(p=>p.id),ids,'REST drift');
match(mcp.map(p=>p.id),Object.keys(profiles).filter(id=>id!==hold),'MCP drift or unapproved gearbox');
match(adapters.map(p=>p.id),new Set(adapters.map(p=>p.id)),'Duplicate adapter');
for (const a of adapters)assert(mcp.some(v=>v.id===a.id),'Unknown adapter '+a.id);
const stamp='src/platform/lab/version.generated.json',receipt='functions/api/data/labStandard.generated.json';
const files=[];
function collect(dir) {
  for(const d of readdirSync(dir,{withFileTypes:true})) {
    if(['node_modules','.git','dist','__tests__','engine-cache'].includes(d.name))continue;
    const f=dir+'/'+d.name;
    if(f==='functions/api/engine'||f===stamp||f===receipt)continue;
    if(d.isDirectory())collect(f);
    else if(/\.(?:[jt]sx?|[cm]js|css|json|html|glsl)$/.test(f)&&!f.endsWith('.generated.html'))files.push(f);
  }
}
for (const d of ['src','functions/api','functions/mcp','functions/control','examples/html-simulation','science-contracts'])collect(d);
files.push('package-lock.json','functions/index.js','vite.config.js','scripts/lab-standard/prepare.mjs');
const hash=createHash('sha256');
for(const f of files.sort())hash.update(f+'\0'+read(f)+'\0');
const revision=hash.digest('hex');
const schema='esbiko.lab.v1';
const labs=Object.values(profiles).sort((a,b)=>a.id<b.id?-1:1).map(p=>{
  const {id,dimension,exercise:a}=p, model=verified.find(v=>v.id===id);
  assert.equal(profiles[id],p,'Profile key mismatch');
  assert([2,3].includes(dimension),id);
  for(const v of [p.name,p.family,p.question,p.source,p.level,p.goal,p.limit,p.transfer,
      a.x,a.y,a.xUnit,a.yUnit,a.assumptions])assert(typeof v==='string'&&v.trim(),id+' missing text');
  assert.equal(new URL(p.source).protocol,'https:',id);
  assert([a.start,a.lo,a.hi,a.step].every(Number.isFinite)&&a.step>0&&a.hi>a.lo&&a.step<=a.hi-a.lo,id);
  evaluate(p,a.start);assert(samplesFor(p).length>=2,id);
  const route=id===html?'/examples/html-simulation/index.html':'/experiments/'+id+'/run';
  if(id!==html)assert.equal(exposed.find(v=>v.id===id).runPath,route);
  const adapter=adapters.find(v=>v.id===id)?.adapterVersion||null;
  const session=adapter?.includes('three-camera')?'camera':adapter?'model':'none';
  if(session==='camera')assert.equal(dimension,3,id+' camera on 2D');
  return {id,name:p.name,dimension,route,entry:refs.get(id)||'examples/html-simulation/main.js',
    subject:p.family,level:p.level,source:p.source,scope:p.limit,goal:p.goal,question:p.question,
    transfer:p.transfer,independentCheck:a,view:dimension===3?'3d-with-independent-check':'2d',
    camera:adapters.find(a=>a.id===id)?.commands.includes('set_camera')?'registered':null,
    modelVersion:model?.modelVersion??null,science:model?'proposal-tested':id===html?'standalone-reference':'legacy',
    modelContract:model?.contractVersion??null,mcp:mcp.some(v=>v.id===id),session,adapter,
    readerCandidate:p.prefix||null,assetReview:'manual',measurement:'observations.v1'};
});
for(const [path,data] of [[stamp,{schema,revision}],[receipt,{schema,revision,labs}]]) {
  const expected=JSON.stringify(data,null,2)+'\n';
  if(process.argv.includes('--check'))assert(read(path)===expected,'Stale '+path+' — regenerate with npm run platform:catalog');
  else writeFileSync(path,expected);
}
console.log(JSON.stringify({schema,revision,web:ids.length,activities:labs.length,science:verified.length,mcp:mcp.length,adapters:adapters.length}));
