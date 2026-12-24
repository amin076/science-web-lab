import React, { useEffect, useRef, useState } from "react";
import { commandLocalCamera, readLocalCameras } from "../agent/localCameraViews.js";

const commands = [
  ["ArrowLeft", "Left", {action:"orbit",yawDegrees:-15}],
  ["ArrowRight", "Right", {action:"orbit",yawDegrees:15}],
  ["ArrowUp", "Up", {action:"orbit",pitchDegrees:10}],
  ["ArrowDown", "Down", {action:"orbit",pitchDegrees:-10}],
  ["+", "Zoom in", {action:"zoom",factor:1.25}],
  ["-", "Zoom out", {action:"zoom",factor:0.8}],
  ["Home", "Reset view", {action:"reset"}],
];
const fmt = n => Number.isFinite(n) ? String(+n.toPrecision(5)) : "–";

export default function CameraControls() {
  const panel = useRef(null);
  const [views,setViews] = useState(readLocalCameras);
  const [selected,select] = useState(null);
  const [message,setMessage] = useState("");
  useEffect(() => {
    let timer, stopped = false;
    const sample = () => {
      if (!document.hidden) setViews(readLocalCameras());
    };
    const observer = new IntersectionObserver(entries => {
      clearInterval(timer);
      if (stopped || !entries.at(-1)?.isIntersecting) return;
      sample();
      timer = setInterval(sample, 350);
    });
    observer.observe(panel.current);
    return () => {
      stopped = true;
      observer.disconnect();
      clearInterval(timer);
    };
  }, []);
  const view = views.find(v=>v.id===selected) || views[0];
  const enabled = command => view && !view.busy &&
    (command.action!=="orbit" || view.canOrbit) && (command.action!=="zoom" || view.canZoom);
  function apply(command) {
    if (!enabled(command)) return;
    try {
      commandLocalCamera(view.id,command);
      setViews(readLocalCameras());
      setMessage("");
    } catch (error) { setMessage(error.message); }
  }
  function onKeyDown(event) {
    if (event.ctrlKey || event.altKey || event.metaKey || event.target.tagName==="SELECT") return;
    const key = event.key==="=" ? "+" : event.key;
    const match = commands.find(([shortcut])=>shortcut===key);
    if (!match) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) apply(match[2]);
  }
  return <section ref={panel} data-testid="lab-camera-controls" aria-label="3D camera controls"
    tabIndex={0} onKeyDown={onKeyDown} style={{display:"grid",gap:10,lineHeight:1.5}}>
    {!view ? <p>No connected 3D camera in this view.</p> : <>
    <strong>3D camera</strong>
    {views.length>1 && <select aria-label="Active camera" value={view.id}
      onChange={e=>select(Number(e.target.value))}>
      {views.map((v,i)=><option key={v.id} value={v.id}>View {i+1}</option>)}
    </select>}
    <div>Focus this panel to use arrows to orbit, + / − to zoom and Home to reset the view.</div>
    <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
      {commands.map(([key,label,command])=><button type="button" key={key}
        data-camera-key={key} disabled={!enabled(command)}
        style={{minWidth:48,minHeight:44,color:"inherit",background:"transparent",
          border:"1px solid currentColor",padding:"6px 11px",borderRadius:8,
          opacity:enabled(command)?1:0.55,cursor:enabled(command)?"pointer":"default"}}
        onClick={()=>apply(command)}>{label}</button>)}
    </div>
    <div role="status">{view.busy?"Automatic movement or locked controls.":message}</div>
    <div style={{fontVariantNumeric:"tabular-nums",overflowWrap:"anywhere"}}>
      <div>Target ({view.target.map(fmt).join(", ")})</div>
      <div>Position ({view.position.map(fmt).join(", ")})</div>
      <div>Distance {fmt(view.distance)} · Near {fmt(view.near)} · Far {fmt(view.far)}
        {Number.isFinite(view.fov) && " · Vertical FOV "+fmt(view.fov)+"°"}</div>
      <small>Camera coordinates use scene units. View changes do not change model parameters.</small>
    </div>
    </>}
  </section>;
}
