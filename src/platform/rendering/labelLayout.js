// A label's screen offset never changes the projected body position or orbit.
const queues=new WeakMap();
export function arrangeLabels(items,stage){
  const used=[],out=[];
  for(const item of items) {
    const {x,y,width:w,height:h}=item;
    let offset=null;
    if(x>=stage.left && x<=stage.right && y>=stage.top && y<=stage.bottom) {
      const left=Math.max(stage.left+3,Math.min(x-w/2,stage.right-w-3));
      for(const line of [0,-1,1,-2,2,-3,3,-4,4,-5,5]){
        const top=y-h/2+line*(h+5);
        if(top<stage.top+2||top+h>stage.bottom-2||left+w>stage.right)continue;
        if(used.some(b=>left<b.right+4 && left+w>b.left-4 && top<b.bottom+3 && top+h>b.top-3))continue;
        offset={dx:left+w/2-x,dy:top+h/2-y};
        used.push({left,top,right:left+w,bottom:top+h});
        break;
      }
    }
    out.push(offset);
  }
  return out;
}
// Collect all anchors for this renderer in one frame. Read the DOM before writing it.
export function queueLabel(canvas,el) {
  if(!el)return;
  let queue=queues.get(canvas);
  if(!queue){
    queue=new Set();queues.set(canvas,queue);
    queueMicrotask(()=>{
      queues.delete(canvas);
      if(!canvas.isConnected)return;
      const stage=canvas.getBoundingClientRect();
      const nodes=[...queue].filter(n=>n.isConnected).sort((a,b)=>a.dataset.planet.localeCompare(b.dataset.planet,'en'));
      const sizes=nodes.map(n=>{
        const r=n.getBoundingClientRect();
        return {x:r.left+r.width/2-(n._labDx||0),y:r.top+r.height/2-(n._labDy||0),width:r.width,height:r.height};
      });
      const positions=arrangeLabels(sizes,stage);
      nodes.forEach((n,i)=>{
        const off=positions[i];
        const dx=off?.dx||0,dy=off?.dy||0;
        n._labDx=dx;n._labDy=dy;
        n.style.visibility=off?'visible':'hidden';
        n.style.transform='translate('+dx+'px,'+dy+'px)';
        const line=n.firstElementChild;
        if(line){
          const len=Math.hypot(dx,dy);
          line.style.width=Math.max(0,len-sizes[i].height/2)+'px';
          line.style.transform='rotate('+Math.atan2(-dy,-dx)+'rad) translateX('+sizes[i].height/2+'px)';
        }
      });
    });
  }
  queue.add(el);
}
