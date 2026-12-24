export const fitView = Object.freeze({x:0, y:0, zoom:1});
const bound=(n,limit)=>Math.max(-limit,Math.min(limit,n));
function finite(...values) {
  if (!values.every(Number.isFinite)) throw new RangeError("Expected finite viewport coordinates");
}
export function constrainView({x,y,zoom}, width,height) {
  finite(x,y,zoom,width,height);
  if (width<=0 || height<=0 || zoom<=0) throw new RangeError("Invalid viewport");
  const z=Math.max(1,Math.min(4,zoom));
  return z===1 ? fitView : {zoom:z,x:bound(x,width*(z-1)/2),y:bound(y,height*(z-1)/2)};
}
// Local CSS pixels, measured from the untransformed host's top left corner.
export function mapPixel(view,width,height,point,inverse=false) {
  const {x,y,zoom}=constrainView(view,width,height);
  finite(point.x,point.y);
  return inverse
    ? {x:(point.x-width/2-x)/zoom+width/2,y:(point.y-height/2-y)/zoom+height/2}
    : {x:(point.x-width/2)*zoom+x+width/2,y:(point.y-height/2)*zoom+y+height/2};
}
