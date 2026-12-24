import assert from "node:assert/strict";
import {registerHooks} from "node:module";


// Enforce the backend's nested-array restriction at the persistence boundary.
// Keep production service logic (transactions, tokens, revisions and adapters) real.
function validateStoredValue(value,inArray=false){
  if(Array.isArray(value)){
    assert.equal(inArray,false,"Firestore forbids directly nested arrays");
    value.forEach(item=>validateStoredValue(item,true));
  }else if(value&&Object.getPrototypeOf(value)===Object.prototype){
    Object.values(value).forEach(item=>validateStoredValue(item));
  }
}
class Timestamp{
  constructor(ms){this.ms=ms;}
  static fromMillis(ms){return new Timestamp(ms);}
  toMillis(){return this.ms;}
  toDate(){return new Date(this.ms);}
}
const documents=new Map();
const ref=path=>({path,
  async get(){return {exists:documents.has(path),data:()=>documents.get(path)};},
  async delete(){documents.delete(path);},
});
const db={
  collection:name=>({doc:id=>ref(name+"/"+id)}),
  async runTransaction(run){
    const pending=[];
    const write=(target,value,merge=false)=>{
      validateStoredValue(value);
      pending.push(()=>documents.set(target.path,merge?
        {...documents.get(target.path),...value}:value));
    };
    const result=await run({get:target=>target.get(),
      set:(target,value)=>write(target,value),
      create:(target,value)=>write(target,value),
      update:(target,value)=>write(target,value,true)});
    pending.forEach(commit=>commit());return result;
  },
};
const firestore=Object.assign(()=>db,{Timestamp});
const key="esbiko-control-storage-test";
globalThis[Symbol.for(key)]={apps:[{}],firestore};
const hooks=registerHooks({resolve(specifier,context,nextResolve){
  return specifier==="firebase-admin"
    ? {url:'data:text/javascript,export default globalThis[Symbol.for("'+key+'")]',shortCircuit:true}
    : nextResolve(specifier,context);
}});
const service=await import("../functions/control/controlService.mjs");
hooks.deregister();delete globalThis[Symbol.for(key)];

export {service,documents,Timestamp,validateStoredValue};
