import { evaluate } from './checks.js';
const readers = new Map();
const listeners = new Set();
export function subscribeReaders(notify) {
  listeners.add(notify); return () => listeners.delete(notify);
}
// Existing local read functions only. Never shim an external host.
export function attachReadings(tools, signal) {
  if (!signal || signal.aborted || !Array.isArray(tools)) return;
  for (const tool of tools) {
    if (!/^(?:[\w]+_get_state|get_(solar_system|doppler|multi_source|orbit_lab)_state)$/.test(tool.name) ||
        typeof tool.execute !== 'function' || tool.annotations?.readOnlyHint === false) continue;
    readers.set(tool.name, tool);
    signal.addEventListener('abort',()=>{
      if (readers.get(tool.name)===tool) {
        readers.delete(tool.name);
        listeners.forEach(f=>f());
      }
    },{once:true});
    listeners.forEach(f=>f());
  }
}
function keyFor(p) {
  return ({orbit:'get_orbit_lab_state',solar:'get_solar_system_state',doppler:'get_doppler_state',multi:'get_multi_source_state'})[p.prefix] || p.prefix+'_get_state';
}
export function hasReading(p){return !!p.prefix && readers.has(keyFor(p))}
const restricted=/token|credential|auth|session|password|email|^uid$|secret|cookie|userId|^file|deviceId|stream|blob|url/i;
function clean(value,depth=0) {
  if(depth>14)throw Error('Reading is too complex to save.');
  if (typeof value==='number'&&!Number.isFinite(value)) throw Error('Non-finite model result.');
  if (Array.isArray(value))return value.map(v=>clean(v,depth+1));
  if (value && typeof value==='object')return Object.fromEntries(Object.entries(value)
    .filter(([k])=>!restricted.test(k)&&!['__proto__','constructor','prototype'].includes(k))
    .map(([k,v])=>[k,clean(v,depth+1)]));
  return value;
}
export async function takeReading(p) {
  const name=keyFor(p),tool=readers.get(name);
  if (!tool || !p.prefix) throw Error('No live reader is attached.');
  const raw=await tool.execute({});
  if (readers.get(name)!==tool) throw Error('View changed during capture. Try again.');
  const answer=typeof raw==='string' ? JSON.parse(raw) : raw;
  if(!answer?.ok || !answer.data) throw Error('The live model did not return a reading.');
  const data=clean(answer.data);
  if (data.simulationId && data.simulationId!==p.id) throw Error('Different simulation reported.');
  if (JSON.stringify(data).length>500000)throw Error('Reading too large. Shorten the run first.');
  return {kind:'live',reader:name, data};
}
export function flatten(value,key='',result=[]) {
  if(value && typeof value==='object') {
    for(const [k,v] of Object.entries(value))flatten(v,key?key+'.'+k:k,result);
  } else result.push([key,value]);
  return result;
}
export function createBook(p, build) {
  return {format:'esbiko.observations.v1',id:p.id,version:build,run:globalThis.crypto.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''),
    prediction:'',explanation:'',notes:[],exercise:p.exercise};
}
export function addRow(book,row) {
  if (book.notes.length>=60) throw Error('Export the current run before starting another.');
  const next={...book,notes:[...book.notes,{...row,revision:book.notes.length+1,recordedAt:new Date().toISOString()}]};
  if(JSON.stringify(next).length>2000000)throw Error('Notebook is full. Export your data.');
  return next;
}
export function restoreBook(p, build, text) {
  if(typeof text!=='string'||text.length>2000000)throw Error('Invalid or oversized notebook.');
  const b=JSON.parse(text);
  if(b?.id!==p.id || b.version!==build || b.format!=='esbiko.observations.v1' ||
     typeof b.run!=='string'||b.run.length>64||!Array.isArray(b.notes)||b.notes.length>60||
     ![b.prediction,b.explanation].every(v=>typeof v==='string'&&v.length<=2000)||
     JSON.stringify(b.exercise)!==JSON.stringify(p.exercise))throw Error('Wrong lab, build or notebook version.');
  for (const [i,row] of b.notes.entries()) {
    if (row.revision!==i+1 || !Number.isFinite(Date.parse(row.recordedAt)))throw Error('Invalid observation order.');
    if(row.kind==='reference'&&evaluate(p,row.x)===row.y)continue;
    if(row.kind==='manual' && typeof row.text==='string' && row.text.trim() && row.text.length<=1200)continue;
    if(row.kind==='live'&&p.prefix&&row.reader===keyFor(p)&&row.data&&typeof row.data==='object'&&
       JSON.stringify(clean(row.data))===JSON.stringify(row.data))continue;
    throw Error('Invalid or inconsistent observation.');
  }
  return {format:b.format,id:b.id,version:b.version,run:b.run,exercise:p.exercise,
    prediction:b.prediction,explanation:b.explanation,notes:b.notes,imported:true};
}
export function toCsv(book) {
  const rows=[['simulation','build','run','revision','wall_time_utc','source','field','raw_value','unit']];
  for(const row of book.notes) {
    const pairs=row.kind==='reference'?[[book.exercise.x,row.x,book.exercise.xUnit],[book.exercise.y,row.y,book.exercise.yUnit]]:
      row.kind==='manual'?[['note',row.text]]:flatten(row.data);
    for (const [key,v,unit] of pairs)rows.push([book.id,book.version,book.run,row.revision,row.recordedAt,row.kind,key,v,unit||'']);
  }
  return rows.map(row=>row.map(v=>{
    const str=typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:String(v??'');
    return '"'+str.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n')+'\r\n';
}
