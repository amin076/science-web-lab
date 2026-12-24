import {flushSync} from "react-dom";
import {useEffect,useRef} from "react";
import {useRemoteSimulationSession} from "./useRemoteSimulationSession.js";
import {publishCameraSnapshot,clearCameraSnapshot} from "../agent/cameraSessionBus.js";
import build from "../lab/version.generated.json" with {type:"json"};

// Wait for real React commits, including effects that keep simulation refs in sync.
const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));

export function useLiveControls(id,controls){
  const current=useRef(controls);
  current.current=controls;
  const cursor=useRef({index:-1});
  const connected=useRemoteSimulationSession(async (snapshot,signal)=>{
    if(snapshot.execution!=="browser"||snapshot.simulationId!==id||snapshot.build!==build.revision)
      throw Object.assign(Error("Reload this simulation to connect"),{status:409});
    const check=()=>signal.throwIfAborted();
    const run=async (method,arg)=>{
      check();
      if(typeof current.current[method]!=="function")throw Error("Unsupported control");
      // Commands arrive outside the React event loop. Commit before reporting
      // a revision, even under GPU load or interruption by animation updates.
      let result;
      flushSync(()=>{result=current.current[method](arg)});
      await result;
      await settle();
      check();
    };
    const events=snapshot.checkpoint.events||[];
    const c=cursor.current;
    for(const event of events){
      if(event.revision<=c.index)continue;
      check();
      try{
        if(["initialize","configure","reset","advance"].includes(event.action)&&current.current.pause)
          await run("pause");
        if(event.restoreTracking){
          publishCameraSnapshot({camera:event.restoreTracking,revision:event.revision});
          await settle();
        }
        switch(event.action){
          case "initialize":case "configure":
            if(Object.keys(event.parameters).length)await run("configure",event.parameters);
            break;
          case "set_camera":{
            const plane=snapshot.cameraMode==="plane";
            flushSync(()=>publishCameraSnapshot({camera:{...event.camera,plane,manualOrbit:!plane},revision:event.revision}));
            await settle();
            if(plane){
              const actual=JSON.parse(document.querySelector(".lab-live[data-plane-view]")?.dataset.planeView??"null");
              if(actual?.zoom!==event.camera.zoom)throw Error("Plane view unavailable");
            }
            break;
          }
          case "advance":await run("advance",event.seconds);break;
          case "play":case "pause":case "reset":await run(event.action);break;
          default:throw Error("Unknown action");
        }
        c.failure=null;
      }catch{
        check();
        c.failure="LAB_REJECTED_"+event.action.toUpperCase();
      }
      c.index=event.revision;
    }
    if(snapshot.cameraMode==="orbit" && snapshot.camera?.zoom && !events.some(a=>a.action==="set_camera"))
      publishCameraSnapshot(snapshot);
  },()=>{
    const c=cursor.current;
    if(c.failure)return {failure:c.failure};
    try{
      const state=current.current.read();
      if(!state?.parameters)throw Error("Unavailable");
      const planeView=document.querySelector(".lab-live[data-plane-view]")?.dataset.planeView;
      const report=planeView?{...state,planeView:JSON.parse(planeView)}:state;
      return {state:JSON.parse(JSON.stringify(report,(key,value)=>{
        if(/^(?:token|sessionId|credentials|authorization|cookie|__proto__|constructor|prototype)$/i.test(key))return undefined;
        if(typeof value==="number"&&!Number.isFinite(value))return null;
        return value;
      }))};
    }catch{return {failure:"LAB_READ_UNAVAILABLE"}}
  },()=>current.current.pause?.());
  useEffect(()=>{if(connected.requested)return ()=>clearCameraSnapshot()},[connected.requested]);
  return connected;
}
