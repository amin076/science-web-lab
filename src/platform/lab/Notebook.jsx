import React,{useRef,useState,useSyncExternalStore} from 'react';
import {flatten,hasReading,restoreBook,subscribeReaders,takeReading,toCsv} from './measurements.js';
import {fmt} from './Reference.jsx';

function saveFile(book,kind) {
  const text=kind==='json'?JSON.stringify(book):toCsv(book);
  const a=document.createElement('a');
  a.download=book.id+'-'+book.run.slice(0,8)+'.'+kind;
  a.href=URL.createObjectURL(new Blob([text],{type:kind==='json'?'application/json':'text/csv;charset=utf-8'}));
  a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
function Reading({row,exercise:a}) {
  if(row.kind==='manual')return <p dir="auto">{row.text}</p>;
  if(row.kind==='reference')return <p>{a.x} {row.x} {a.xUnit} → {a.y} <b>{fmt(row.y)} {a.yUnit}</b></p>;
  const pairs=flatten(row.data);
  return <details><summary>Model snapshot · {pairs.length} values</summary>
    <table><tbody>{pairs.slice(0,60).map(([k,v],i)=><tr key={i}><th scope="row">{k}</th><td>{String(v)}</td></tr>)}</tbody></table>
    {pairs.length>60&&<p>Download the file to see all values.</p>}</details>;
}
export default function Notebook({p,book,change,save,announce,enabled}) {
  const [text,write]=useState(''),[busy,setBusy]=useState(false);
  const [pending,review]=useState(null);
  const input=useRef(null);
  const available=useSyncExternalStore(subscribeReaders,()=>hasReading(p),()=>false);
  async function capture(){
    try{setBusy(true);save(await takeReading(p))}catch(e){announce(e.message)}
    finally{setBusy(false)}
  }
  async function readFile(e) {
    const file=e.target.files?.[0]; e.target.value='';
    if(!file)return;
    review(null);
    try {
      if(file.size>9000000)throw Error('File too large');
      review(restoreBook(p,book.version,await file.text()));
    } catch {announce('Could not import. Check the lab, build, file size and reference values.')}
  }
  return <div>
    <div className="lab-tag">Local notebook · {book.notes.length} / 60</div>
    <h3>What did you observe?</h3>
    <p>Times below mark when you saved a row. Physical time appears only if the model returns it.</p>
    {book.imported&&<p>Imported observations. Reference calculations were rechecked. Live readings and notes from the file remain unverified.</p>}
    {available&&enabled?<button type="button" disabled={busy} data-lab-read="" onClick={capture}>Read live state</button>:
      <p>This view has no active state reader. Enter observations or use the independent check.</p>}
    <label>Observation and units<textarea dir="auto" maxLength={1200} value={text} onChange={e=>write(e.target.value)}/></label>
    <button type="button" disabled={!text.trim()} onClick={()=>{if(save({kind:'manual',text:text.trim()}))write('')}}>Add observation</button>
    {book.notes.slice().reverse().map(row=><article key={row.revision}>
      <strong>{'#'+row.revision+' · '+row.kind}</strong> <time dateTime={row.recordedAt}>{new Date(row.recordedAt).toLocaleTimeString()}</time>
      <Reading row={row} exercise={book.exercise}/></article>)}
    <label>Explain your results<textarea dir="auto" maxLength={2000} value={book.explanation} onChange={e=>change({...book,explanation:e.target.value})}/></label>
    <p>Stored in this tab until you leave. Export JSON to keep your full notebook. The CSV contains the observation rows.</p>
    <div className="lab-buttons">
      <button type="button" data-lab-json="" onClick={()=>saveFile(book,'json')}>Save JSON</button>
      <button type="button" disabled={!book.notes.length} data-lab-csv="" onClick={()=>saveFile(book,'csv')}>Save CSV</button>
      <button type="button" onClick={()=>input.current.click()}>Import JSON</button>
      <input ref={input} hidden type="file" accept=".json,application/json" onChange={readFile}/>
    </div>
    {pending&&<article><p>Replace the current notebook with {pending.notes.length} imported observations? The running simulation stays unchanged.</p>
      <div className="lab-buttons"><button type="button" onClick={()=>{change(pending);review(null);write('');announce('Notebook restored.')}}>Replace notebook</button>
      <button type="button" onClick={()=>review(null)}>Cancel</button></div></article>}
  </div>
}
