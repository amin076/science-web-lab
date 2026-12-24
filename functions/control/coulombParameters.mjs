const bounded=(limit,unit)=>({type:"number",minimum:-limit,maximum:limit,description:unit});
export const properties={
  q1:bounded(10,"µC"),q2:bounded(10,"µC"),
  x1:bounded(8,"m"),y1:bounded(5,"m"),z1:bounded(8,"m"),
  x2:bounded(8,"m"),y2:bounded(5,"m"),z2:bounded(8,"m"),
  showField:{type:"boolean"},showFlux:{type:"boolean"}
};
export const defaults={q1:1,q2:-1,x1:-3,y1:0,z1:0,x2:3,y2:0,z2:0,showField:false,showFlux:true};
