import React, {useId} from 'react';
import {evaluate,samplesFor} from './checks.js';
export const fmt=n=>Number(n.toPrecision(6)).toString();
export default function Reference({profile:p,value,setValue,save}) {
  const titleId=useId();
  const a=p.exercise, y=evaluate(p,value),rows=samplesFor(p);
  if (!rows.some(r=>r.x===value)) {rows.push({x:value,y});rows.sort((a,b)=>a.x-b.x)}
  const ys=rows.map(r=>r.y),min=Math.min(...ys),max=Math.max(...ys);
  const xy=(input,output)=>[64+300*(input-a.lo)/(a.hi-a.lo),156-127*(output-min)/(max-min||1)];
  const [cx,cy]=xy(value,y);
  return <div className="lab-check">
    <div className="lab-tag">Independent 2D check</div>
    <h3>{p.question}</h3>
    <p>{a.assumptions}</p>
    <div className="lab-plot">
      <div><strong>{a.y}</strong><output data-lab-output="" aria-live="polite">{fmt(y)} {a.yUnit}</output></div>
      <svg viewBox="0 0 400 186" role="img" aria-labelledby={titleId}>
        <title id={titleId}>{a.x} ({a.xUnit}) versus {a.y} ({a.yUnit}). {value} gives {fmt(y)}.</title>
        {[0,.5,1].map(k=><g key={k}><path d={'M64 '+(156-k*127)+'h300'} stroke="#38566b"/>
          <text x="57" y={160-k*127} textAnchor="end">{Number((min+(max-min)*k).toPrecision(3))}</text></g>)}
        <polyline points={rows.map(r=>xy(r.x,r.y).join(',')).join(' ')} stroke="#61e4cf" fill="none" strokeWidth="2.2"/>
        <path d={'M'+cx+' 156V'+cy+'H64'} stroke="#efbf65" strokeDasharray="4 3" fill="none"/>
        <circle cx={cx} cy={cy} r="5" fill="#ffcb73" stroke="#092033" strokeWidth="1.5"/>
        <text x="65" y="176">{a.lo}</text><text x="365" textAnchor="end" y="176">{a.hi}</text>
      </svg>
      <label>{a.x} · {value} {a.xUnit}
        <input type="range" min={a.lo} max={a.hi} step={a.step} value={value}
          data-lab-slider="" aria-valuetext={value+' '+a.xUnit}
          onChange={ev=>setValue(ev.currentTarget.valueAsNumber)}/>
      </label>
    </div>
    <p>A separate calculation. The live simulation keeps its own controls and clock.</p>
    <div className="lab-buttons">
      <button type="button" className="lab-primary" data-lab-add="" onClick={()=>save({kind:'reference',x:value,y})}>Save this result</button>
      <button type="button" onClick={()=>setValue(a.start)}>Reset check</button>
    </div>
    <details><summary>Read sampled values as a table</summary><table>
      <thead><tr><th>{a.x} ({a.xUnit})</th><th>{a.y} ({a.yUnit})</th></tr></thead>
      <tbody>{rows.map(r=><tr key={r.x}><td>{fmt(r.x)}</td><td>{fmt(r.y)}</td></tr>)}</tbody>
    </table></details>
  </div>
}
