import {springAt,springDefaults} from "../control/springMass.mjs";

// Render in the host itself. All session traffic travels through the tool bridge.
const layout=`
<style>
#spring-panel{--edge:color-mix(in srgb,currentColor 17%,transparent);border:1px solid var(--edge);border-radius:16px;overflow:hidden;min-width:0}
#spring-panel .rail,#spring-panel footer{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:12px}
#spring-panel .rail{font-size:13px;justify-content:space-between;font-variant-numeric:tabular-nums}
#spring-panel svg{display:block;width:100%;height:auto;background:#0b2331}
#spring-panel .metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-bottom:1px solid var(--edge)}
#spring-panel .metrics>div{padding:12px 8px;min-width:0}
#spring-panel .metrics>div+div{border-inline-start:1px solid var(--edge)}
#spring-panel small{opacity:.78;font-size:11px}
#spring-panel b{display:block;overflow-wrap:anywhere;font:600 clamp(15px,3.6vw,22px) system-ui;font-variant-numeric:tabular-nums}
#spring-panel button{font:13px system-ui;border:1px solid var(--edge);border-radius:9px;color:inherit;background:transparent;min-height:38px;padding:7px 12px;cursor:pointer}
#spring-panel button:first-child{background:#087366;color:white;border-color:transparent}
#spring-panel button:disabled{opacity:.55;cursor:default}
#spring-panel button:focus-visible{outline:3px solid #3ca6cc;outline-offset:2px}
#spring-panel .foot{margin:0 12px 10px;line-height:1.5;font-size:12px;opacity:.8}
</style>
<div class="rail"><span id="spring-mass"></span><span id="spring-k"></span><span id="spring-b"></span></div>
<svg viewBox="0 0 520 232" role="img" aria-label="Mass on a spring beside a displacement trace">
 <defs>
  <clipPath id="spring-viewport"><rect width="157" height="232"/></clipPath>
  <linearGradient id="spring-amber" x2="0" y2="1"><stop stop-color="#ffe6a2"/><stop offset="1" stop-color="#e7a23d"/></linearGradient>
 </defs>
 <path stroke="#234657" fill="none" d="M182 46h316M182 84h316M182 160h316M182 198h316M182 46v152M261 46v152M340 46v152M419 46v152M498 46v152"/>
 <path stroke="#7796a8" stroke-dasharray="5 4" d="M12 122H498"/>
 <g clip-path="url(#spring-viewport)"><g id="spring-view">
  <path stroke="#96b6c7" stroke-width="4" d="M42 15H116"/>
  <path id="spring-coil" stroke="#c2deeb" stroke-width="2.5" fill="none"/>
  <g id="spring-body"><rect x="49" y="-17" width="60" height="34" rx="7" fill="url(#spring-amber)"/>
   <text text-anchor="middle" fill="#372313" x="79" y="5" font-size="14" id="spring-label"></text>
   <path id="spring-arrow" fill="none" stroke="#ffde9e" stroke-width="2"/>
  </g>
 </g></g>
 <g fill="#c5d8e2" font-size="14"><text x="181" y="26">Displacement · m</text>
 <text x="498" y="26" text-anchor="end" id="spring-time" fill="#81e7d0"></text>
 <text x="161" y="127">0</text>
 <text x="182" y="219" id="spring-left"></text><text x="498" y="219" text-anchor="end" id="spring-right"></text></g>
 <path id="spring-trace" fill="none" stroke="#6be4cd" stroke-width="2.7"/>
 <circle id="spring-point" r="5" fill="#b7ffee"/>
</svg>
<div class="metrics">
 <div><small>Position · m</small><b id="spring-x"></b></div>
 <div><small>Velocity · m/s</small><b id="spring-v"></b></div>
 <div><small>Energy · J</small><b id="spring-energy"></b></div>
</div>
<footer>
 <button id="spring-run" type="button">Run 2 s</button>
 <button id="spring-step" type="button">+0.25 s</button>
 <button id="spring-pause" type="button">Pause</button>
 <button id="spring-reset" type="button">Reset</button>
 <button id="spring-refresh" type="button">Sync</button>
</footer>
<p class="foot" id="spring-note" role="status"></p>`;

export function createSpringPanel(data,call,ready) {
  const root=document.createElement("section");
  root.id="spring-panel";root.innerHTML=layout;
  document.querySelector("main").append(root);
  const el=k=>root.querySelector("#spring-"+k);
  const status=document.getElementById("status");
  const txt=(k,v)=>{el(k).textContent=v};
  const attr=(k,name,v)=>el(k).setAttribute(name,v);
  const session=data.remoteSession, credentials=session?{sessionId:session.sessionId,token:session.token}:null;
  const start={...springDefaults,...data.parameters},id=data.simulation.id;
  let current=null,origin=null,active=true,busy=false,anim=0,timer,failures=0,idle=0;
  const fmt=n=>Math.abs(n)>=1e5?n.toExponential(2):n.toFixed(3);
  const energy=p=>(p.k*p.displacement**2+p.mass*p.velocity**2)/2;
  const preview=(p,t,revision)=>({simulationId:id,revision,parameters:p,elapsedSeconds:t,
    state:{parameters:p,energyJ:energy(p)},running:false});
  function controls(){
    for(const button of root.querySelectorAll("button"))button.disabled=busy || (!!session&&!ready());
    el("pause").hidden=!current?.running;
    el("refresh").hidden=!session;
  }
  function draw(p,t){
    const scale=Math.max(.001,Math.sqrt(2*energy(origin.parameters)/p.k));
    const y=122+64*p.displacement/scale;
    const view=current.camera||{x:0,y:0,zoom:1};
    const z=view.zoom;
    attr("view","transform","translate("+(79+(z-1)*78*view.x)+" "+(116+(z-1)*116*view.y)+") scale("+z+") translate(-79 -116)");
    attr("body","transform","translate(0 "+y+")");
    let path="M79 15V25";
    for(let i=1;i<=160;i++)path+=" L"+(79+14*Math.sin(i*Math.PI/8))+" "+(25+(y-49)*i/160);
    attr("coil","d",path+"V"+(y-17));
    const v=34*Math.tanh(p.velocity/4),s=Math.sign(v);
    attr("arrow","d",!p.showVectors||Math.abs(v)<2?"":"M39 0V"+v+"m-4 "+(-5*s)+"l4 "+(5*s)+" 4 "+(-5*s));
    const span=Math.max(.5,Math.min(5,10*Math.sqrt(p.mass/p.k)));
    const left=Math.max(origin.elapsedSeconds,t-span);
    txt("left",left.toFixed(2)+" s");txt("right",(left+span).toFixed(2)+" s");
    txt("time","t = "+fmt(t)+" s");
    const x=182+316*(t-left)/span;
    const n=Math.ceil((t-left)/span*180);
    let trace="";
    if(p.showTrails&&n>0){
      for(let i=0;i<=n;i++){
        const d=springAt(origin.parameters,left+(t-left)*i/n-origin.elapsedSeconds).displacement;
        trace+=(i?"L":"M")+(182+(x-182)*i/n)+" "+(122+64*d/scale);
      }
    }
    attr("trace","d",trace);attr("point","cx",x);attr("point","cy",y);
  }
  function apply(next){
    if(!active||next?.simulationId!==id||!next.state?.parameters||
      (session && next.sessionId && next.sessionId!==session.sessionId))throw Error("Mismatched snapshot");
    if(current && next.revision<=current.revision)return false;
    const prev=current, p=next.state.parameters, t=next.elapsedSeconds;
    const delta=prev?t-prev.elapsedSeconds:0;
    const predicted=prev&&delta>=0?springAt(prev.parameters,delta):null;
    // Never bridge an intervening parameter edit or reset with a guessed trace.
    const continuous=predicted&&["mass","k","damping"].every(k=>p[k]===prev.parameters[k])&&
      ["displacement","velocity"].every(k=>Math.abs(p[k]-predicted[k])<1e-8);
    current={...next,parameters:p};
    if(!continuous)origin=current;
    txt("label",p.mass+" kg");txt("mass","Mass "+p.mass+" kg");txt("k","k "+p.k+" N/m");
    txt("b","b "+p.damping+" N·s/m");
    root.querySelector(".metrics").hidden=!p.showInfo;
    txt("x",fmt(p.displacement));txt("v",fmt(p.velocity));txt("energy",fmt(next.state.energyJ));
    status.textContent=session?"Session · "+(next.running?"Ready to advance":"Paused")+" · revision "+next.revision:"Standalone preview";
    const done=()=>{
      draw(p,t);txt("note",session?"Measured at "+fmt(t)+" s · Use Sync to read the same session.":"Preview only. Create a session for agent control.");
    };
    cancelAnimationFrame(anim);
    if(continuous&&delta>0&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
      const begin=performance.now();
      txt("note","Replaying the last interval. The numbers show the final reading.");
      const frame=now=>{
        const ratio=Math.min(1,(now-begin)/Math.min(2000,1000*delta));
        if(ratio>=1)return done();
        draw({...p,...springAt(prev.parameters,delta*ratio)},prev.elapsedSeconds+delta*ratio);
        anim=requestAnimationFrame(frame);
      };
      anim=requestAnimationFrame(frame);
    }else done();
    controls();return true;
  }

  function schedule(){
    clearTimeout(timer);
    if(!session||!active||document.hidden||failures>=3||idle>60||!ready())return;
    timer=setTimeout(()=>request("read"),idle<12?2000:6000);
  }
  async function request(action,seconds){
    if(!active||busy)return;
    if(session&&!ready()){
      txt("note","Waiting for tool access from the chat host.");return;
    }
    busy=true;controls();
    try{
      if(!session){
        const reset=action==="reset";
        const p=reset?start:{...current.parameters,...springAt(current.parameters,seconds)};
        apply(preview(p,reset?0:current.elapsedSeconds+seconds,current.revision+1));return;
      }
      const write=action!=="read";
      const args=write?{...credentials,expectedRevision:current.revision,requestId:crypto.randomUUID()}:credentials;
      if(seconds!==undefined)args.seconds=seconds;
      const answer=await call(action+"_simulation_session",args);
      if(!active)return;
      if(write&&answer.sessionId!==session.sessionId)throw Error("Session mismatch");
      const changed=apply(write?answer.result:answer);
      idle=changed?0:idle+1;
      failures=0;
      if(!changed)status.textContent="Session · "+(current.running?"Ready to advance":"Paused")+" · revision "+current.revision;
    }catch{
      if(!active)return;
      ++failures;
      status.textContent="Showing the last confirmed state. Sync to check the session.";
      // Only refresh. A mutation may already have committed.
    }finally{
      busy=false;
      if(active){controls();schedule()}
    }
  }
  function resume(){
    if(!active||!session||document.hidden)return;
    controls();failures=idle=0;
    if(ready())request("read");
  }
  el("step").onclick=()=>request("advance",.25);
  el("run").onclick=()=>request("advance",2);
  el("reset").onclick=()=>request("reset");
  el("pause").onclick=()=>request("pause");
  el("refresh").onclick=resume;
  apply(session?data.initialSnapshot:preview(start,0,0));
  document.addEventListener("visibilitychange",resume);
  window.addEventListener("esbiko-host-ready",resume);
  schedule();
  return {destroy(){
    active=false;cancelAnimationFrame(anim);clearTimeout(timer);
    document.removeEventListener("visibilitychange",resume);
    window.removeEventListener("esbiko-host-ready",resume);
    root.remove();
  }};
}
