// CSS pixels, just like the pointer and terminal code. Preserve explicit coordinates.
export function freePosition(parts,width,height,x,y) {
  if(x!==undefined&&y!==undefined)return {x,y};
  const cx=x??width/2,cy=y??height/2;
  const fits=(a,b)=>parts.every(p=>Math.abs(p.x-a)>=126||Math.abs(p.y-b)>=116);
  if(fits(cx,cy))return {x:cx,y:cy};
  const list=[];
  function axis(fixed,n,margin,step) {
    if(fixed!==undefined)return [fixed];
    const values=new Set([n/2]);
    for(let i=margin;i<=n-margin;i+=step)values.add(i);
    if(n>=2*margin)values.add(n-margin);
    return [...values];
  }
  for(const a of axis(x,width,64,16))for(const b of axis(y,height,58,16)){
    if(fits(a,b))list.push({x:a,y:b});
  }
  const dist=p=>Math.hypot(p.x-cx,p.y-cy);
  return list.sort((a,b)=>dist(a)-dist(b))[0]||null;
}
