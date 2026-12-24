/* eslint-env node */
import {prepareBrowserReport} from "./browserObservation.mjs";
import release from "../api/data/labStandard.generated.json" with {type:"json"};
import admin from "firebase-admin";
import {createHash,randomBytes,randomUUID,timingSafeEqual} from "node:crypto";
import {SIMULATION_CONTROL_ID} from "./controlCore.mjs";
import {requireSimulationControlAdapter,listSimulationControlAdapters} from "./adapterRegistry.mjs";
import {encodeControlCheckpoint,decodeControlCheckpoint} from "./checkpointStorage.mjs";

if(!admin.apps.length)admin.initializeApp();
const db=admin.firestore();
const collection=db.collection("simulationControlSessionsV1");
const quota=db.collection("simulationControlHourlyLimitsV1");
const SESSION_MINUTES=30;
const MAX_CREATES_PER_HOUR=40;
const MAX_MODIFICATIONS_PER_HOUR=1200;
const MAX_SESSION_MODIFICATIONS_PER_HOUR=300;

const failure=(status,code,message)=>Object.assign(new Error(message),{status,code});
const hash=token=>createHash("sha256").update(token).digest();
function validToken(saved,provided){
 if(typeof provided!=="string"||!/^[0-9a-f]{64}$/.test(provided)||typeof saved!=="string")return false;
 const expected=Buffer.from(saved,"hex"),actual=hash(provided);
 return expected.length===actual.length&&timingSafeEqual(expected,actual);
}
function validateId(id){
 if(typeof id!=="string"||!/^[0-9a-f-]{36}$/.test(id))throw failure(400,"INVALID_SESSION","Invalid session ID");
}
function expireCheck(data){
 if(data.expiresAt?.toMillis?.()<=Date.now())throw failure(410,"SESSION_EXPIRED","Session expired; create a new session");
}
export function getControlDescriptor(simulationId=SIMULATION_CONTROL_ID){return requireSimulationControlAdapter(simulationId).descriptor;}
export {listSimulationControlAdapters};
export async function createControlSession(parameters={},simulationId=SIMULATION_CONTROL_ID){
 const adapter=requireSimulationControlAdapter(simulationId);
 const doc=adapter.create(parameters);
 const id=randomUUID(),token=randomBytes(32).toString("hex"),now=Date.now();
 const ref=collection.doc(id);
 const limitId=new Date(now).toISOString().slice(0,13).replace(/[^0-9]/g,"");
 const quotaRef=quota.doc(limitId);
 await db.runTransaction(async tx=>{
  const rateDoc=await tx.get(quotaRef);
  const current=rateDoc.exists?rateDoc.data()?.count||0:0;
  if(current>=MAX_CREATES_PER_HOUR)throw failure(429,"RATE_LIMIT","Session creation quota reached; retry later");
  tx.set(quotaRef,{count:current+1,expiresAt:admin.firestore.Timestamp.fromMillis(now+7200e3)});
  tx.create(ref,{...encodeControlCheckpoint(doc),sessionVersion:adapter.descriptor.adapterVersion,tokenHash:hash(token).toString("hex"),
   createdAt:admin.firestore.Timestamp.fromMillis(now),
   expiresAt:admin.firestore.Timestamp.fromMillis(now+SESSION_MINUTES*60000)});
 });
 return {sessionId:id,token,expiresAt:new Date(now+SESSION_MINUTES*60000).toISOString(),
  simulationId:adapter.id,revision:0,capabilities:adapter.descriptor};
}
async function authorizedSnapshot(id,token){
 validateId(id);
 const doc=await collection.doc(id).get();
 if(!doc.exists)throw failure(404,"SESSION_NOT_FOUND","Session not found");
 const data=doc.data();
 if(!validToken(data.tokenHash,token))throw failure(403,"INVALID_SESSION_TOKEN","Invalid session token");
 expireCheck(data);
 return decodeControlCheckpoint(data);
}
function checkVersion(data){
 const current=getControlDescriptor(data.simulationId).adapterVersion;
 if(data.sessionVersion==="esbiko-universal-three-camera.v1" && current==="esbiko-browser-model.v1")return;
 if(data.sessionVersion && data.sessionVersion!==current)
  throw failure(409,"SESSION_VERSION_CHANGED","Create a new session for this version");
}
function publicDoc(data,includeCheckpoint=false){
 return {...requireSimulationControlAdapter(data.simulationId).expose(data),expiresAt:data.expiresAt.toDate().toISOString(),
   sessionVersion:getControlDescriptor(data.simulationId).adapterVersion,
   lastCommand:data.lastCommand??null,
   view:data.attached?.revision===data.revision ? data.attached : null,
   ...(includeCheckpoint?{checkpoint:data.checkpoint,viewProtocol:1,build:release.revision}:{})};
}
export async function readControlSession({sessionId,token,includeCheckpoint=false,sinceRevision}){
 const data=await authorizedSnapshot(sessionId,token);
 checkVersion(data);
 if(Number.isInteger(sinceRevision)&&sinceRevision===data.revision)
  return {sessionId,revision:data.revision,unchanged:true};
 const doc=publicDoc(data,includeCheckpoint);
 if(doc.execution==="browser" && doc.reportedAt){
   doc.ageSeconds=Math.max(0,Math.floor((Date.now()-Date.parse(doc.reportedAt))/1000));
   if(doc.ageSeconds>=30&&doc.delivery==="observed")doc.delivery="stale";
 }
 return {sessionId,...doc};
}
// A receipt says that an authenticated client applied a model snapshot.
// It cannot prove GPU pixels, camera animation completion, or human attention.
export async function acknowledgeView({sessionId,token,revision,build,clientId,sequence,observation}){
 validateId(sessionId);
 if(!Number.isSafeInteger(revision)||revision<0||build!==release.revision)
  throw failure(409,"VIEW_MISMATCH","Reload the lab for the current version");
 const ref=collection.doc(sessionId);
 return db.runTransaction(async tx=>{
  const snap=await tx.get(ref);
  if(!snap.exists)throw failure(404,"SESSION_NOT_FOUND","Session not found");
  const data=snap.data();
  if(!validToken(data.tokenHash,token))throw failure(403,"INVALID_SESSION_TOKEN","Invalid session token");
  expireCheck(data);checkVersion(data);
  if(revision!==data.revision)throw failure(409,"REVISION_CONFLICT","Read the latest revision");
  if(getControlDescriptor(data.simulationId).execution==="browser"){
   const update=prepareBrowserReport(data,{revision,build,clientId,sequence,observation});
   tx.update(ref,update);
   return {revision,accepted:true};
  }
  if(data.attached?.revision!==revision || data.attached?.build!==build)
   tx.update(ref,{attached:{revision,build,reportedAt:new Date().toISOString(),kind:"client-applied"}});
  return {revision,accepted:true};
 });
}
function canonical(input){
 if(Array.isArray(input))return input.map(canonical);
 if(input && typeof input==="object")return Object.fromEntries(Object.keys(input).sort().map(k=>[k,canonical(input[k])]));
 return input;
}
export async function commandControlSession({sessionId,token,request,expectedRevision,requestId}){
 validateId(sessionId);
 const ref=collection.doc(sessionId);
 const windowId=new Date().toISOString().slice(0,13).replace(/[^0-9]/g,"");
 const actionLimitRef=quota.doc("action-"+windowId);
 const sessionLimitRef=quota.doc("session-"+sessionId+"-"+windowId);
 return db.runTransaction(async tx=>{
  const [snapshot,actionLimit,sessionLimit]=await Promise.all([tx.get(ref),tx.get(actionLimitRef),tx.get(sessionLimitRef)]);
  if(!snapshot.exists)throw failure(404,"SESSION_NOT_FOUND","Session not found");
  let data=snapshot.data();
  if(!validToken(data.tokenHash,token))throw failure(403,"INVALID_SESSION_TOKEN","Invalid session token");
  expireCheck(data);
  checkVersion(data);
  data=decodeControlCheckpoint(data);
  let fingerprint;
  if(requestId!==undefined){
   if(typeof requestId!=="string"||!/^[0-9a-f-]{36}$/i.test(requestId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)
    throw failure(400,"INVALID_RECEIPT","A request UUID requires expectedRevision");
   fingerprint=hash(JSON.stringify(canonical({request,expectedRevision}))).toString("hex");
   const previous=data.receipts?.find(r=>r.id===requestId);
   if(previous){
    if(previous.fingerprint!==fingerprint)throw failure(409,"REQUEST_ID_CONFLICT","Use a new identifier for a new command");
    return {sessionId,revision:previous.revision,currentRevision:data.revision,duplicate:true,mutation:false,
      requestId,result:null,readRequired:true};
   }
  }
  if(expectedRevision!==undefined&&(!Number.isInteger(expectedRevision)||expectedRevision!==data.revision))
   throw failure(409,"REVISION_CONFLICT","Session revision changed; read state and retry");
  const {document:next,result,mutation}=requireSimulationControlAdapter(data.simulationId).execute(data,request);
  if(mutation){
   const sessionSpent=sessionLimit.exists?sessionLimit.data()?.count||0:0;
   if(sessionSpent>=MAX_SESSION_MODIFICATIONS_PER_HOUR)
     throw failure(429,"SESSION_CONTROL_LIMIT","Hourly session command budget exhausted; retry later");
   const spent=actionLimit.exists?actionLimit.data()?.count||0:0;
   if(spent>=MAX_MODIFICATIONS_PER_HOUR)
     throw failure(429,"GLOBAL_CONTROL_LIMIT","Hourly control command budget exhausted");
   tx.set(sessionLimitRef,{count:sessionSpent+1,
     expiresAt:admin.firestore.Timestamp.fromMillis(Date.now()+7200e3)});
   tx.set(actionLimitRef,{count:spent+1,
     expiresAt:admin.firestore.Timestamp.fromMillis(Date.now()+7200e3)});
   const newExpiry=admin.firestore.Timestamp.fromMillis(Date.now()+SESSION_MINUTES*60000);
   const lastCommand={action:request.action,revision:next.revision,requestId:requestId??null};
   // Bound metadata. Older replays still fail the expected-revision check.
   const receipts=requestId?[...(data.receipts??[]).slice(-31),{id:requestId,fingerprint,revision:next.revision}]:data.receipts??[];
   tx.update(ref,{lastCommand,receipts,checkpoint:encodeControlCheckpoint(next).checkpoint,revision:next.revision,running:next.running,
    camera:next.camera,commandCount:next.commandCount,simulatedSeconds:next.simulatedSeconds,
    expiresAt:newExpiry});
  }
  return {sessionId,revision:next.revision,mutation,result,...(requestId?{requestId}:{})};
 });
}
export async function deleteControlSession({sessionId,token}){
 const doc=await authorizedSnapshot(sessionId,token);
 const ref=collection.doc(sessionId);
 await ref.delete();
 return {sessionId,closed:true};
}
