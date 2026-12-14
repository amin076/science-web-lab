import {useEffect} from "react";
import {solarPositions,solarScale} from "@/esbiko-physics/astronomy/solarSessionModel.js";

// Keep the shared clock and session running on devices without WebGL 2.
export default function OrbitMap({canvas,clock,remote,running,speed,scaleMode,epochDays,showLabels,showOrbits,focus,onPositions}) {
  useEffect(()=>{
    const node=canvas.current,ctx=node.getContext("2d");
    const scale=solarScale(scaleMode);
    let frame,last=performance.now();
    function draw(now){
      const dt=(now-last)/1000;
      last=now;
      if(!remote&&running&&clock.running!==false){
        clock.current.elapsedSeconds+=dt;
        clock.current.phaseSeconds+=dt*speed;
      }
      const positions=solarPositions({scaleMode,epochDays},clock.current.phaseSeconds);
      onPositions(positions);
      const w=node.clientWidth,h=node.clientHeight;
      if(node.width!==w||node.height!==h){node.width=w;node.height=h;}
      ctx.fillStyle="#050510";
      ctx.fillRect(0,0,w,h);
      ctx.save();
      ctx.translate(w/2,h/2+24);
      const k=Math.min(w,h-120)*0.46/(scale[focus]?.orbitMajor||scale.neptune.orbitMajor);
      for(const [id,[x,,z]] of Object.entries(positions)){
        const body=scale[id];
        if(showOrbits&&body.orbitMajor){
          ctx.strokeStyle="#294369";
          ctx.beginPath();
          ctx.ellipse(-k*body.focusOffset,0,k*body.orbitMajor,k*body.orbitMinor,0,0,2*Math.PI);
          ctx.stroke();
        }
        ctx.fillStyle=id==="sun"?"#ffbe53":body.trailColor||"#abdfff";
        ctx.beginPath();
        ctx.arc(k*x,k*z,id==="sun"?6:3,0,2*Math.PI);
        ctx.fill();
        if(showLabels&&(id===focus||body.orbitMajor*k>30))ctx.fillText(id,k*x+5,k*z-5);
      }
      ctx.restore();
      frame=requestAnimationFrame(draw);
    }
    frame=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(frame);
  },[canvas,clock,remote,running,speed,scaleMode,epochDays,showLabels,showOrbits,focus,onPositions]);
  return <><canvas className="h-full w-full" ref={canvas} data-orbit-map="2d"/>
    <p className="absolute bottom-2 left-3 text-xs text-sky-100">2D orbit map · WebGL 2 unavailable</p></>;
}
