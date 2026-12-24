import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,BookOpen,NotebookPen,Maximize2,Minimize2,X} from 'lucide-react';
import profiles from './activities.json' with {type:'json'};
import build from './version.generated.json' with {type:'json'};
import {createBook,addRow} from './measurements.js';
import CameraControls from './CameraControls.jsx';
import PlaneControls from './PlaneControls.jsx';
import Capture from './Capture.jsx';
import Notebook from './Notebook.jsx';
import Reference from './Reference.jsx';
import './lab.css';
import {OrbitMapMode} from './OrbitMapMode.js';

class Recovery extends React.Component {
  state={error:false};
  static getDerivedStateFromError(){return {error:true}}
  componentDidCatch(){this.props.onError()}
  render(){return this.state.error?null:this.props.children}
}
const tabs=['Guide','Reference','Notes','View','Capture'];
function Guide({p,book,change,open}) {
  const [level,setLevel]=useState('school');
  const a=p.exercise;
  return <>
    <div className="lab-tag">{p.dimension}D · Investigation</div>
    <h3>{p.question}</h3>
    <div className="lab-buttons">
      {['school','university'].map(l=><button key={l} type="button" aria-pressed={l===level} onClick={()=>setLevel(l)}>{l==='school'?'School':'University'}</button>)}
    </div>
    <label>Predict before changing {a.x.toLowerCase()}
      <textarea dir="auto" value={book.prediction} maxLength={2000} placeholder="I expect … because …" onChange={e=>change({...book,prediction:e.target.value})}/>
    </label>
    <p>{level==='school'?'Change one quantity at a time. Save two observations and explain the difference.':
      'Derive the relation, check dimensions and compare the two results. Explain any discrepancy using the assumptions below.'}</p>
    <details><summary>Hint 1 · Set up the comparison</summary>
      <p>Vary {a.x.toLowerCase()} ({a.xUnit}). Compare {a.y.toLowerCase()} ({a.yUnit}).</p>
      <details><summary>Hint 2 · Assumptions</summary><p>{a.assumptions}</p></details>
    </details>
    <button type="button" className="lab-primary" onClick={()=>open('Reference')}>Try the reference calculation</button>
    <article><strong>Apply the idea</strong><p>{p.transfer}</p></article>
    <details><summary>Model, source and limits</summary>
      <p>{a.assumptions}</p><p dir="rtl" lang="fa">{p.goal} · {p.limit}</p>
      <p>Background reading · <a target="_blank" rel="noopener noreferrer" href={p.source}>{new URL(p.source).hostname}</a></p>
      <p>Build {book.version.slice(0,12)} · {p.id}</p>
      <p>Exercise bounds apply to the independent check. Follow the scale, reference frame and units in the original model for live observations.</p>
    </details>
  </>
}
function webGLAvailable(){
  try {
    const gl=document.createElement('canvas').getContext('webgl2');
    if(!gl)return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  }catch{return false}
}
export default function LabFrame({id,onBack,children}) {
  const p=profiles[id],rootRef=useRef(null),dialog=useRef(null),frame=useRef(null), opener=useRef(null);
  const [book,change]=useState(()=>createBook(p,build.revision));
  const [value,setValue]=useState(p.exercise.start);
  const [tab,setTab]=useState('Guide'),[notice,announce]=useState('');
  const [recording,setRecording]=useState(false),[full,setFull]=useState(false);
  const [generation,restart]=useState(0);
  const orbit=id==='astronomy.space.solar-system-v2';
  const [mapOnly,setMapOnly]=useState(false);
  // Let the orbital model choose its own working renderer on first mount.
  const [fallback,setFallback]=useState(()=>!orbit&&p.dimension===3&&!webGLAvailable()?'WebGL 2 is unavailable.':'');
  function recover(reason){
    if(orbit&&!mapOnly){setMapOnly(true);restart(n=>n+1);return}
    setFallback(reason);
  }
  const close=()=>{dialog.current?.close();opener.current?.focus()};
  const open=(next,from)=>{
    if(from)opener.current=from;
    announce('');setTab(next);
    if(!dialog.current.open)dialog.current.showModal();
    dialog.current.scrollTop=0;
  };
  const save=row=>{
    try{const next=addRow(book,row);change(next);announce('Saved observation '+next.notes.length+' in Notes.');return true}
    catch(e){announce(e.message);return false}
  };
  useEffect(()=>{
    const live=rootRef.current;
    function lost(event){
      if(!event.target?.isConnected)return;
      event.preventDefault();recover('The graphics context was lost.');
    }
    function toggle(e){
      if(e.key==='F2'&&!e.repeat){e.preventDefault();if(dialog.current?.open)close();else open('Guide',document.activeElement)}
    }
    function sync(){setFull(document.fullscreenElement===frame.current)}
    live?.addEventListener('webglcontextlost',lost,true);
    window.addEventListener('keydown',toggle);
    document.addEventListener('fullscreenchange',sync);
    return ()=>{live?.removeEventListener('webglcontextlost',lost,true);window.removeEventListener('keydown',toggle);document.removeEventListener('fullscreenchange',sync)};
  },[mapOnly]);
  async function fullscreen(){
    try{if(full)await document.exitFullscreen();else await frame.current.requestFullscreen()}
    catch{open('View');announce('Full screen is unavailable in this browser or embed.')}
  }
  return <div className="es-lab" data-esbiko-lab={id} data-dimension={p.dimension} data-lab-build={build.revision} ref={frame}>
    <div className="lab-top" data-lab-toolbar="" role="toolbar" aria-label="Lab tools">
      <button type="button" aria-label="Back to Lab" onClick={onBack}><ArrowLeft size={18}/></button>
      <span className="lab-dim">{p.dimension}D</span><strong title={p.name}>{p.name}</strong>
      {recording&&<button type="button" className="lab-rec" onClick={e=>open('Capture',e.currentTarget)}>● REC</button>}
      <button type="button" data-lab-guide="" aria-haspopup="dialog" aria-keyshortcuts="F2" onClick={e=>open('Guide',e.currentTarget)}><BookOpen size={17}/>Lab guide</button>
      <button type="button" aria-label="Open notebook" title="Notebook" onClick={e=>open('Notes',e.currentTarget)}><NotebookPen size={18}/>{book.notes.length>0&&book.notes.length}</button>
      {document.fullscreenEnabled&&<button type="button" aria-label={full?'Exit full screen':'Full screen'} onClick={fullscreen}>{full?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button>}
    </div>
    <div className="lab-stage">
      <div ref={rootRef} className="lab-live" hidden={!!fallback}>
        {!fallback&&<Recovery key={generation} onError={()=>recover('The interactive view could not start.')}>
          <OrbitMapMode.Provider value={mapOnly}>{children}</OrbitMapMode.Provider>
        </Recovery>}
      </div>
      {fallback&&<div className="lab-fallback"><div className="lab-content">
        <h2>{p.name}</h2><p role="status">{fallback} Use the independent 2D check below. Retrying starts a new scene and preserves your notebook.</p>
        <button type="button" onClick={()=>{if(p.dimension===3&&!webGLAvailable())return setFallback('WebGL 2 is still unavailable.');setMapOnly(false);restart(n=>n+1);setFallback('')}}>Retry original view</button>
        <Reference {...{profile:p, value,setValue,save}}/><p role="status">{notice}</p>
      </div></div>}
    </div>
    <dialog className="lab-dialog" ref={dialog} aria-label={p.name+' lab tools'} onClose={()=>announce('')} onKeyDown={ev=>{ev.stopPropagation();if(ev.key==="F2"&&!ev.repeat){ev.preventDefault();close()}}}>
      <div className="lab-content">
        <div className="lab-heading"><h2>{p.name}</h2><button type="button" data-lab-close="" aria-label="Close lab tools" onClick={close}><X size={18}/></button></div>
        <nav aria-label="Lab sections">{tabs.map(t=><button key={t} type="button" aria-pressed={tab===t} {...{['data-lab-'+(t==='Guide'?'intro':t.toLowerCase())]:''}} onClick={()=>open(t)}>{t}</button>)}</nav>
        {notice&&<p role="status" className="lab-notice">{notice}</p>}
        <div hidden={tab!=='Guide'}><Guide {...{p,book,change,open}}/></div>
        <div hidden={tab!=='Reference'}><Reference {...{profile:p,value,setValue,save}}/></div>
        <div hidden={tab!=='Notes'}><Notebook {...{p,book,change,save,announce}} enabled={!fallback}/></div>
        <div hidden={tab!=='View'}>{fallback?<p>Only the 2D check is active.</p>:p.dimension===3?<CameraControls/>:<PlaneControls rootRef={rootRef}/>}
          <p>View controls change the display only. The simulation may keep running. Pause in the original view before comparing states.</p></div>
        <div hidden={tab!=='Capture'}><Capture key={generation+fallback} rootRef={rootRef} id={id} onRecordingChange={setRecording}/></div>
      </div>
    </dialog>
  </div>
}
