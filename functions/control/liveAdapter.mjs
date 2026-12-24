// The browser owns these engines. A request log is not an observation.
import manifest from "../mcp/data/simulationAgentManifest.generated.json" with { type:"json" };
import cameraIds from "./data/threeCameraIds.generated.json" with {type:"json"};
import {createThreeCameraSessionAdapter} from "./threeCameraSessionAdapter.mjs";
import {mechanics} from "./live/mechanics.mjs";
import {space} from "./live/space.mjs";
import {waves} from "./live/waves.mjs";
import {electricity} from "./live/electricity.mjs";

export const liveSpecs = {...mechanics,...space,...waves,...electricity};
const invalid = msg => {throw Object.assign(new Error(msg),{code:"INVALID_CONTROL_INPUT",status:400})};
function validatePatch(parameters,properties,spec,prior){
  if(!parameters || Object.getPrototypeOf(parameters)!==Object.prototype || !Object.keys(parameters).length)
    invalid("A nonempty parameter patch is required");
  for(const [key,v] of Object.entries(parameters)){
    if(!Object.hasOwn(properties,key))invalid("Unsupported parameter: "+key);
    const p=properties[key];
    if(!["number","integer","string","boolean"].includes(p.type) ||
       (p.type==="integer" ? !Number.isSafeInteger(v) : typeof v!==p.type) ||
       (typeof v==="number" && (!Number.isFinite(v)||v<p.minimum||v>p.maximum)) ||
       (typeof v==="string" && (v.length>Math.min(160,p.maxLength??160)||v.length<(p.minLength??1)||/[\x00-\x1f<>]/.test(v))) ||
       (p.enum && !p.enum.includes(v))) invalid("Invalid value for "+key);
  }
  if(JSON.stringify(parameters).length>2600||spec.validate?.(parameters,prior)===false)
    invalid("Unsupported parameter combination. Check this lab's schema.");
  return {...parameters};
}
export function liveAdapter(id){
  const spec=liveSpecs[id], cam=cameraIds.includes(id)?createThreeCameraSessionAdapter(id):null;
  const properties={};
  for(const key of new Set([...spec.keys,...Object.keys(spec.properties??{})])){
    const rule=spec.properties?.[key]??manifest[id]?.parameterSchema?.properties?.[key];
    if(!rule?.type)throw Error("No schema: "+id+" / "+key);
    properties[key]=rule;
  }
  const commands=["get_state","get_capabilities","configure","reset",
    ...(spec.playback?["play","pause","get_trajectory"]:[]),"set_camera",...(spec.advance?["advance","step"]:[])];
  const descriptor={id,adapterVersion:"esbiko-browser-model.v1",execution:"browser",requiresOpenView:true,
    clock:spec.playback?"native-browser-playback":"static",schema:{type:"object",properties,additionalProperties:false},
    commands,transport:["http","mcp"],supportedMedia:{serverVideoCapture:false},
    units:spec.notes,cameraMode:cam?"orbit":"plane",
    cameraControls:cam?"Orbit yaw/pitch in degrees, zoom 0.2 to 8, durationSeconds 0 to 30."+
      (spec.autoFollow?" A camera command holds the view. Reset or select a new focus target to resume tracking.":""):
      "Magnify the visible lab panel, not model coordinates. Zoom 1–4. While zoomed, pan using x/y from -1 to 1. Zoom 1 restores local interaction.",
    ...(spec.advance?{stepSeconds:1/60}:{}),limits:{maxCommands:80,maxSamples:12,...(spec.advance?{maxAdvanceSeconds:2}:{})},
    protocol:"Create a session and keep the panel visible. Changes are queued. Read until delivery=observed for the matching revision. state contains browser reports, never inferred results. Configuration pauses playback. Reset invokes the lab reset. Reload reconstructs commands, not elapsed motion. Samples are coarse browser observations."};
  function expose(doc){
    const att=doc.attached?.revision===doc.revision?doc.attached:null;
    const seen=att?.kind==="browser-model" ? JSON.parse(doc.liveReadout) : null;
    const failed=att?.kind==="browser-error";
    return {simulationId:id,revision:doc.revision,commandCount:doc.commandCount,execution:"browser",
      delivery:failed?"failed":seen?"observed":"pending",...(failed?{failure:att.failure}:{}),
      requested:{parameters:doc.checkpoint.parameters??{},running:doc.running},
      parameters:seen?.parameters??null,state:seen,running:seen?.running??null,
      elapsedSeconds:seen?.elapsedSeconds??null,reportedAt:att?.reportedAt??null,
      camera:doc.camera,cameraMode:cam?"orbit":"plane"};
  }
  return {id,descriptor,expose,
    create(parameters={}){
      if(!parameters||Object.getPrototypeOf(parameters)!==Object.prototype)invalid("Expected object");
      const p=Object.keys(parameters).length?validatePatch(parameters,properties,spec,{}):{};
      return {simulationId:id,checkpoint:{parameters:p,events:[{revision:0,action:"initialize",parameters:p}]},
        revision:0,commandCount:0,running:false,simulatedSeconds:0,camera:cam?cam.create().camera:{x:0,y:0,zoom:1}};
    },
    execute(doc,request){
      const {action}=request;
      if(!commands.includes(action))invalid("Unsupported operation for this browser model");
      if(action==="get_state")return {document:doc,result:expose(doc),mutation:false};
      if(action==="get_capabilities")return {document:doc,result:descriptor,mutation:false};
      if(action==="get_trajectory"){
        const limit=request.limit??12;
        if(!Number.isInteger(limit)||limit<1||limit>300)invalid("Invalid sample limit");
        return {document:doc,mutation:false,result:{source:"browser",timeBasis:"report time",points:JSON.parse(doc.liveSamples??"[]").filter(p=>p.revision>=(doc.checkpoint.resetRevision??0)).slice(-limit)}};
      }
      if(doc.commandCount>=80)invalid("Session command limit reached");
      const revision=doc.revision+1;
      const next={...doc,revision,commandCount:doc.commandCount+1,checkpoint:{...doc.checkpoint}};
      const event={action,revision};
      if(action==="configure"){
        event.parameters=validatePatch(request.parameters,properties,spec,doc.checkpoint.parameters??{});
        next.checkpoint.parameters=id==="physics.electricity.circuits"?event.parameters:
          {...doc.checkpoint.parameters,...event.parameters};
        next.running=false;
      }else if(action==="reset"){
        next.running=false;
        next.checkpoint.parameters={};
        next.checkpoint.resetRevision=revision;
      }else if(action==="set_camera"){
        if(!request.camera||!Object.keys(request.camera).length)invalid("Empty camera request");
        if(cam)next.camera=cam.execute(doc,request).document.camera;
        else{
          for(const [k,v] of Object.entries(request.camera)){
            if(!["x","y","zoom"].includes(k)||!Number.isFinite(v)||(k==="zoom"?(v<1||v>4):Math.abs(v)>1))
              invalid("Plane view accepts zoom 1–4 and x/y in [-1,1]");
          }
          next.camera={...doc.camera,...request.camera};
          if(next.camera.zoom===1){
            if(request.camera.x||request.camera.y)invalid("Zoom in before panning");
            next.camera={x:0,y:0,zoom:1};
          }
        }
        event.camera=next.camera;
      }else if(action==="step"){
        event.action="advance";
        event.seconds=descriptor.stepSeconds;next.running=false;
      }else if(action==="advance"){
        if(!Number.isFinite(request.seconds)||request.seconds<=0||request.seconds>2)invalid("Invalid duration");
        event.seconds=request.seconds;next.running=false;
      }else next.running=action==="play";
      if(spec.autoFollow && (action==="reset" || (action==="configure" && event.parameters.focusTarget!==undefined))){
        next.camera=cam.create().camera;
        event.restoreTracking=next.camera;
      }
      const events=[...(doc.checkpoint.events??[]),event];
      if(Buffer.byteLength(JSON.stringify(events))>100000)invalid("Command log full. Start a new session.");
      next.checkpoint.events=events;
      return {document:next,mutation:true,result:{action,...expose(next)}};
    }};
}
export const liveAdapters=Object.keys(liveSpecs).map(liveAdapter);
