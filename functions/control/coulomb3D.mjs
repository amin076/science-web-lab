// The quantitative experiment is electrostatics. Do not present the browser's
// illustrative damped animation as a calibrated time integrator.
import {measureCoulomb} from "../api/engine/measureCoulomb.mjs";
import {createThreeCameraSessionAdapter} from "./threeCameraSessionAdapter.mjs";
import {properties,defaults} from "./coulombParameters.mjs";

const id="physics.electricity.coulomb-law-3d", orbit=createThreeCameraSessionAdapter(id);
const descriptor={...orbit.descriptor,adapterVersion:"esbiko-coulomb-static.v1",
  commands:[...orbit.descriptor.commands,"configure","reset"], defaults,
  units:{charge:"µC",coordinates:"m",force:"N",camera:orbit.descriptor.units},
  schema:{type:"object",properties,additionalProperties:false},
  mode:"electrostatics", description:"Static signed charges. Set coordinates to control separation. Reset restores session defaults. No time evolution. Camera motion is independent."};
const invalid=message=>Object.assign(new Error(message),{status:400,code:"INVALID_CONTROL_INPUT"});
function validated(parameters){
  if(!parameters||typeof parameters!=="object"||Array.isArray(parameters))throw invalid("Expected parameters");
  for(const [key,v] of Object.entries(parameters)){
    const rule=Object.hasOwn(properties,key)&&properties[key];
    if(!rule||typeof v!==rule.type||(rule.type==="number"&&
      (!Number.isFinite(v)||v<rule.minimum||v>rule.maximum)))throw invalid("Invalid charge, position or display option");
  }
  return {...defaults,...parameters};
}
function expose(doc){
  // A camera-only document from a previous deployment has no parameters.
  const p=validated(doc.checkpoint?.parameters??{});
  const delta=[p.x2-p.x1,p.y2-p.y1,p.z2-p.z1];
  const distance=Math.sqrt(delta.reduce((s,v)=>s+v*v,0));
  const force=measureCoulomb(p.q1,p.q2,distance);
  const sign=force.direction==="repulsive"?-1:1;
  const forceOnFirstN=force.valid?delta.map(v=>sign*v/distance*force.newtons||0):null;
  return {...orbit.expose(doc),parameters:p,adapterVersion:descriptor.adapterVersion,
    state:{parameters:p,camera:doc.camera,k:8.99e9,distance,force,forceOnFirstN,
      forceOnSecondN:forceOnFirstN?.map(v=>-v||0)??null,
      units:{distance:"m",k:"N m²/C²","force.newtons":"N","force.magnitude":"mN",vectors:"N"},
      limitation:force.valid?null:"No finite measurement below 0.0001 m."}};
}
export const coulombAdapter={id,descriptor,expose,
  create(parameters={}){return {...orbit.create(),checkpoint:{parameters:validated(parameters)}};},
  execute(doc,request){
    if(request.action==="get_state")return {document:doc,mutation:false,result:expose(doc)};
    if(request.action==="get_capabilities")return {document:doc,mutation:false,result:descriptor};
    let next;
    if(request.action==="set_camera")next=orbit.execute(doc,request).document;
    else {
      if(!["reset","configure"].includes(request.action))throw invalid("Unsupported electrostatic operation");
      if(doc.commandCount>=descriptor.limits.maxCommands)throw invalid("Session command limit reached");
      let parameters=defaults;
      if(request.action==="configure"){
        validated(request.parameters);
        if(!Object.keys(request.parameters).length)throw invalid("No change requested");
        parameters=validated({...expose(doc).parameters,...request.parameters});
      }
      next={...doc,checkpoint:{parameters},commandCount:doc.commandCount+1,revision:doc.revision+1};
    }
    return {document:next,mutation:true,result:expose(next)};
  }
};
