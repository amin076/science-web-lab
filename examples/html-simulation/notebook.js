import profiles from '../../src/platform/lab/activities.json' with {type:'json'};
import stamp from '../../src/platform/lab/version.generated.json' with {type:'json'};
import {evaluate,samplesFor} from '../../src/platform/lab/checks.js';
import {addRow,createBook,toCsv,restoreBook} from '../../src/platform/lab/measurements.js';
export function setupLab(id,runtime) {
  const p=profiles[id], a=p.exercise, $=id=>document.getElementById('lab-'+id);
  let book=createBook(p,stamp.revision);
  const slider=$('angle');
  Object.assign(slider,{min:a.lo,max:a.hi,step:a.step,value:a.start});
  $('task').textContent=p.question+' '+a.assumptions;
  $('transfer').textContent=p.transfer;
  $('area').dataset.labBuild=stamp.revision;
  $('area').dataset.esbikoLab=id;
  function update() {
    const x=slider.valueAsNumber,y=evaluate(p,x);
    $('value').textContent=x+'° → '+y.toFixed(3)+' m';
    return {x,y,kind:'reference'};
  }
  slider.oninput=update;update();
  for(const row of samplesFor(p)) {
    const tr=$('samples').insertRow();
    tr.insertCell().textContent=row.x+'°';
    tr.insertCell().textContent=row.y.toFixed(3)+' m';
  }
  const announce=t=>{$('notice').textContent=t};
  function action(key,fn){$(key).onclick=()=>{try{fn()}catch(e){announce(e.message)}}}
  function save(row){
    book=addRow(book,row);
    announce('Saved '+row.kind+' #'+book.notes.length+' · '+(row.kind==='reference'?$('value').textContent:row.data.elapsedSeconds.toFixed(3)+' s'));
  }
  action('save',()=>save(update()));
  action('live',()=>{
    const {simulationId,physics,error,parameters,elapsedSeconds,running}=runtime.getState();
    if(error||!physics||simulationId!==id)throw Error('No valid state');
    save({kind:'live',reader:p.prefix+'_get_state',data:{simulationId,parameters,physics,elapsedSeconds,running}});
  });
  for(const ext of ['csv','json'])action(ext,()=>{
    const link=document.createElement('a');
    book.prediction=$('predict').value;book.explanation=$('explain').value;
    const str=ext==='csv'?toCsv(book):JSON.stringify(book);
    link.download=id+'-'+book.run.slice(0,8)+'.'+ext;
    link.href=URL.createObjectURL(new Blob([str],{type:ext==='csv'?'text/csv':'application/json'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),4000);
  });
  $('import').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    try{
      if(file.size>9000000)throw Error('Too large');
      const replacement=restoreBook(p,stamp.revision,await file.text());
      if(!window.confirm('Replace this notebook with '+replacement.notes.length+' rows?'))return;
      book=replacement;$('predict').value=book.prediction;$('explain').value=book.explanation;
      announce('Imported '+book.notes.length+' rows. Imported live data is unverified.');
    }catch{announce('File must match this simulation, build and format.')}
  };
}
