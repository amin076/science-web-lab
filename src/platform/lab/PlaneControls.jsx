import {subscribeCameraSnapshot} from "../agent/cameraSessionBus.js";
import React, {useEffect,useLayoutEffect,useState} from "react";
import {createPortal} from "react-dom";
import {fitView,constrainView} from "./planeView.js";

const moves = [
  ["+","Zoom in",1.25],["-","Zoom out",0.8],
  ["ArrowLeft","Pan left",1,-40,0],["ArrowRight","Pan right",1,40,0],
  ["ArrowUp","Pan up",1,0,-40],["ArrowDown","Pan down",1,0,40],
  ["Home","Fit",0],
];

export default function PlaneControls({rootRef}) {
  const [view,setView]=useState(fitView);
  const reset=()=>setView(fitView);
  const active=view.zoom>1;
  useEffect(()=>subscribeCameraSnapshot(camera=>{
    const host=rootRef.current;
    if (!host||camera?.plane!==true||!host.clientWidth||!host.clientHeight)return;
    const w=host.clientWidth,h=host.clientHeight,z=camera.zoom;
    setView(constrainView({zoom:z,x:camera.x*w*(z-1)/2,y:camera.y*h*(z-1)/2},w,h));
  }),[rootRef]);
  useLayoutEffect(()=>{
    const host=rootRef.current;
    if(!host)return;
    host.dataset.planeView=JSON.stringify(view);
    return ()=>{delete host.dataset.planeView};
  },[view,rootRef]);
  useLayoutEffect(()=>{
    const host=rootRef.current;
    if (!active || !host) return;
    const previous=[host.style.transform,host.style.transformOrigin,host.inert];
    host.style.transformOrigin="center center";
    host.style.transform="translate("+view.x+"px,"+view.y+"px) scale("+view.zoom+")";
    host.inert=true;
    return ()=>{
      [host.style.transform,host.style.transformOrigin,host.inert]=previous;
    };
  },[rootRef,view,active]);
  useEffect(()=>{
    const host=rootRef.current;
    if (!active || !host) return;
    const width=host.clientWidth,height=host.clientHeight;
    const observer=new ResizeObserver(()=>{
      if (host.clientWidth!==width || host.clientHeight!==height) reset();
    });
    observer.observe(host);
    window.addEventListener("resize",reset);
    return ()=>{
      window.removeEventListener("resize",reset);
      observer.disconnect();
    };
  },[rootRef,active]);
  function apply([,,factor,x=0,y=0]) {
    const host=rootRef.current;
    if (!factor || !host?.clientWidth || !host?.clientHeight) return reset();
    const width=host.clientWidth,height=host.clientHeight;
    setView(v=>{
      const zoom=Math.max(1,Math.min(4,v.zoom*factor));
      return constrainView({zoom,x:v.x*zoom/v.zoom+x,y:v.y*zoom/v.zoom+y},width,height);
    });
  }
  function keyDown(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const move=moves.find(([k])=>k===(e.key==="=" ? "+" : e.key));
    if (!move) return;
    e.preventDefault();
    e.stopPropagation();
    apply(move);
  }
  return <section tabIndex={0} onKeyDown={keyDown} aria-label="2D view magnifier"
    data-testid="lab-plane-controls" style={{display:"grid",gap:10,lineHeight:1.5}}>
    <strong>2D magnifier · {Math.round(view.zoom*100)}%</strong>
    <div>Zoom to inspect the live view. Canvas picking and input are disabled while magnified. Fit to interact again. Model units and time are unchanged.</div>
    <div>Focus here and press + / − to zoom, arrows to pan, Home to fit.</div>
    <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
      {moves.map(move=><button type="button" key={move[0]} data-view-key={move[0]}
        disabled={move[2]===1.25?view.zoom>=4:!active}
        style={{minHeight:44,minWidth:48,padding:"6px 10px",borderRadius:8,
          background:"transparent",color:"inherit",border:"1px solid currentColor"}}
        onClick={()=>apply(move)}>{move[1]}</button>)}
    </div>
    {active && createPortal(<button type="button" onClick={reset} data-view-reset=""
      style={{position:"fixed",bottom:"max(12px,env(safe-area-inset-bottom))",left:"50%",
        transform:"translateX(-50%)",minHeight:44,borderRadius:12,zIndex:1350,
        background:"#143751",color:"white",border:"1px solid #78dbef",padding:"6px 14px"}}>
      Fit to interact · {Math.round(view.zoom*100)}%
    </button>,rootRef.current?.closest("[data-esbiko-lab]") || document.body)}
  </section>;
}
