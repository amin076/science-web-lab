import {ENTIRE_SOLAR_EDUCATIONAL,ENTIRE_SOLAR_SEMI_REALISTIC,ENTIRE_SOLAR_REALISTIC}
  from "../../simulations/subjects/astronomy/space/solar-system/physics/entireSolarScale.jsx";
import {validateModelPatch} from "../mechanics/simplePendulumModel.js";
export const SOLAR_DEFAULTS={speed:1,scaleMode:"educational",focusTarget:"system",showTrails:true,showOrbits:true,showAxis:true,showStars:true,showLabels:true};
export const SOLAR_SCHEMA={type:"object",additionalProperties:false,properties:{
  speed:{type:"number",minimum:0,maximum:30},scaleMode:{type:"string",enum:["educational","semiRealistic","realistic"]},
  focusTarget:{type:"string",enum:["system","sun","mercury","venus","earth","moon","mars","jupiter","saturn","uranus","neptune"]},
  ...Object.fromEntries(["showTrails","showOrbits","showAxis","showStars","showLabels"].map(k=>[k,{type:"boolean"}]))}};
export const SOLAR_V2_SCHEMA={...SOLAR_SCHEMA,properties:{...SOLAR_SCHEMA.properties,
  epochDays:{type:"number",minimum:-36525,maximum:36525}}};

// A reference calendar for an idealised model. All periapses occur at day zero.
export function eccentricAnomaly(data,days){
  const e=data.focusOffset/data.orbitMajor;
  const mean=(days%data.year)/data.year*2*Math.PI;
  let E=mean;
  for(let i=0;i<6;i++) E-=(E-e*Math.sin(E)-mean)/(1-e*Math.cos(E));
  return E;
}
export const solarScale=mode=>mode==="realistic"?ENTIRE_SOLAR_REALISTIC:mode==="semiRealistic"?ENTIRE_SOLAR_SEMI_REALISTIC:ENTIRE_SOLAR_EDUCATIONAL;
// Both editions use the control panel's day scale. Only V2 exposes an epoch offset.
// This clock describes ideal orbits, not positions at an actual observation date.
export function solarPlanetPosition(data,phaseSeconds,epochDays=0){
  const a=eccentricAnomaly(data,epochDays+phaseSeconds);
  return [Math.cos(a)*data.orbitMajor-data.focusOffset,0,Math.sin(a)*data.orbitMinor];
}
export function solarMoonPosition(data,phaseSeconds,epochDays=0){
  const a=(epochDays+phaseSeconds)/(data.period||1)*2*Math.PI;
  return [data.orbitRadius*Math.cos(a),0,data.orbitRadius*Math.sin(a)];
}
function incline([x,y,z],degrees=0){const a=degrees*Math.PI/180;return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a),z];}
export function solarPositions(parameters,phaseSeconds){
  const scale=solarScale(parameters.scaleMode),positions={sun:[0,0,0]};
  for(const id of ["mercury","venus","earth","mars","jupiter","saturn","uranus","neptune"])
    positions[id]=incline(solarPlanetPosition(scale[id],phaseSeconds,parameters.epochDays),scale[id].inclination);
  positions.moon=incline(solarMoonPosition(scale.moon,phaseSeconds,parameters.epochDays),scale.moon.inclination).map((v,i)=>v+positions.earth[i]);
  return positions;
}
export function createSolarSessionModel(initial={},v2=false){
  const schema=v2?SOLAR_V2_SCHEMA:SOLAR_SCHEMA;
  let parameters={...SOLAR_DEFAULTS,...(v2?{epochDays:0}:{})},elapsedSeconds=0,phaseSeconds=0,trail=[];
  const configure=patch=>{
    validateModelPatch(schema,patch);
    if (!v2 && patch.scaleMode !== undefined && patch.scaleMode !== parameters.scaleMode) trail=[];
    parameters={...parameters,...patch};
  };configure(initial);
  return {configure,reset(){elapsedSeconds=0;phaseSeconds=0;trail=[];},
    advance(seconds){elapsedSeconds+=seconds;phaseSeconds+=seconds*parameters.speed;trail.push([elapsedSeconds,...solarPositions(parameters,phaseSeconds).earth]);trail=trail.slice(-400);},
    snapshot:()=>({parameters:{...parameters},elapsedSeconds,phaseSeconds,positions:solarPositions(parameters,phaseSeconds),
      positionUnits:"display scene units",model:"Kepler ellipses, common periapsis epoch, circular moon, 1 day/phase second; not ephemerides"}),
    checkpoint:()=>({parameters:{...parameters},elapsedSeconds,phaseSeconds,
      ...(v2?{}:{clockVersion:2}),trail:structuredClone(trail)}),
    restore(cp){
      validateModelPatch(schema,cp.parameters);
      if(![cp.elapsedSeconds,cp.phaseSeconds].every(Number.isFinite))throw new Error("Invalid solar checkpoint");
      // Never join samples from the former one-tenth-rate clock to new samples.
      const nextTrail=v2||cp.clockVersion===2?structuredClone(cp.trail||[]):[];
      parameters={...cp.parameters};elapsedSeconds=cp.elapsedSeconds;phaseSeconds=cp.phaseSeconds;trail=nextTrail;
    },
    trajectory:()=>structuredClone(trail),clearTrails:()=>{trail=[];}};
}
