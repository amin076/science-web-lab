import build from "../lab/version.generated.json" with {type:"json"};
import {useEffect,useRef,useState} from "react";
import {createSessionSyncQueue,sessionRetryDelay} from "./sessionSyncQueue.js";
export function useRemoteSimulationSession(onSnapshot){
  const expected=new URLSearchParams(window.location.search).get("remoteSessionId");
  const callback=useRef(onSnapshot);callback.current=onSnapshot;
  const dispatchRef=useRef(null),[status,setStatus]=useState(expected?"Connecting to private session":"Local simulation");
  useEffect(()=>{
    if(!expected)return;
    let remote=null,active=true,lastRevision=-1,timer,failures=0,terminal=false;
    const queue=createSessionSyncQueue();
    let pendingView=null,stopGeneration=0,uncertain=false;
    const route=window.location.pathname.match(/^\/experiments\/([^/]+)\/run\/?$/)?.[1];
    const abort=new AbortController();
    async function request(suffix="",body){
      if(!remote)throw new Error("Session credentials not attached");
      const response=await fetch("/api/v1/control/sessions/"+encodeURIComponent(expected)+suffix,{
        method:body?"POST":"GET",headers:{"X-Esbiko-Control-Token":remote.token,...(body?{"Content-Type":"application/json"}:{})},
        ...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",signal:AbortSignal.any([abort.signal,AbortSignal.timeout(12000)])});
      const result=await response.json();if(!response.ok||!result.ok)throw Object.assign(new Error(result.message||result.error||"Session unavailable"),{status:response.status});return result;
    }
    async function sync(){
      const snapshot=await request("?checkpoint=1"+(lastRevision>=0?"&since="+lastRevision:""));
      if(active&&!snapshot.unchanged&&snapshot.revision>lastRevision){
        if(snapshot.sessionId!==expected || (route&&snapshot.simulationId!==route))
          throw Object.assign(new Error("Wrong session or lab"),{status:403});
        await callback.current(snapshot);
        lastRevision=snapshot.revision;
        setStatus("Private session connected · revision "+lastRevision);
        pendingView=snapshot.viewProtocol===1&&snapshot.build===build.revision?lastRevision:null;
      }
      if(active&&pendingView!==null&&!document.hidden){
        const revision=pendingView;
        // Report snapshot handling separately from model execution or pixel proof.
        pendingView=null;
        request("/view",{revision,build:build.revision}).catch(error=>{
          if(active&&lastRevision===revision&&error.status!==409)pendingView=revision;
        });
      }
      uncertain=false;
      return snapshot;
    }
    dispatchRef.current=(action,input={})=>{
      const stop=action==="pause"||action==="stop_presentation";
      if(stop)stopGeneration++;
      const generation=stopGeneration;
      return queue.run(async()=>{
        if(!remote||terminal||!active)throw new Error("Private session unavailable");
        if(generation!==stopGeneration)throw new Error("Superseded by user stop");
        if(lastRevision<0||uncertain)await sync();
        if(generation!==stopGeneration)throw new Error("Superseded by user stop");
        try{
          // Stopping has priority even if another tab just advanced the model.
          const guard=stop?{}:{expectedRevision:lastRevision,requestId:crypto.randomUUID()};
          const result=await request("/commands",{...input,action,...guard});
          await sync();
          return result.result;
        }catch(error){
          // Never repeat a mutation following a lost response or stale revision.
          uncertain=true;
          await sync().catch(()=>{});
          if(active)setStatus(uncertain?"Readback pending. Reconnecting…":"Command unconfirmed. Check revision "+lastRevision);
          throw error;
        }
      });
    };
    async function poll(){
      if(!active||terminal)return;
      if(document.hidden){timer=setTimeout(poll,1000);return;}
      try{
        await queue.run(sync);
        failures=0;
        if(active){
          setStatus("Private session connected · revision "+lastRevision);
          window.parent.postMessage({type:"esbiko-control-attached-v1",sessionId:expected},remote.origin);
        }
      }catch(e){
        if(!active)return;
        failures++;
        terminal=[401,403,404,409,410].includes(e.status);
        setStatus(terminal?"Private session unavailable. Open a new session.":"Connection interrupted. Retrying…");
      }
      if(active&&!terminal)timer=setTimeout(poll,sessionRetryDelay(failures));
    }
    const attach=event=>{
      const message=event.data;
      if(event.source!==window.parent||message?.type!=="esbiko-control-session-v1"||message.sessionId!==expected||
        typeof message.token!=="string"||!/^[a-f0-9]{64}$/.test(message.token)||remote)return;
      remote={token:message.token,origin:event.origin};
      poll();
    };
    window.addEventListener("message",attach);
    return()=>{active=false;abort.abort();clearTimeout(timer);queue.close();remote=null;dispatchRef.current=null;window.removeEventListener("message",attach);};
  },[expected]);
  return {requested:!!expected,status,command:(action,input)=>dispatchRef.current?dispatchRef.current(action,input):Promise.reject(new Error("Private session is connecting"))};
}
