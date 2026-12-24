import React, { useEffect, useMemo } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";

// Canvas-backed labels remain in WebGL captures. No downloadable fonts or remote fallback.
export default function LocalLabel({children, fontSize=1, color="white",
  outlineColor="black", outlineWidth=0, anchorX="center", anchorY="middle",
  position, rotation, maxWidth=Infinity}) {
  const text=React.Children.toArray(children).join("");
  const canvasMap=useMemo(()=>{
    const canvas=document.createElement("canvas");
    const ctx=canvas.getContext("2d");
    const size=96, font="600 96px system-ui, sans-serif";
    ctx.font=font;
    const margin=12;
    const limit=Math.min(2000,Math.max(1,size*maxWidth/Math.max(0.00001,fontSize)));
    const lines=[""];
    for (const word of text.split(/\s+/)) {
      const index=lines.length-1;
      const next=lines[index] ? lines[index]+" "+word : word;
      if (lines[index] && ctx.measureText(next).width>limit) lines.push(word);
      else lines[index]=next;
    }
    const longest=Math.max(1,...lines.map(line=>ctx.measureText(line).width));
    canvas.width=Math.ceil(Math.min(limit,longest))+2*margin;
    canvas.height=lines.length*120;
    ctx.font=font;
    ctx.textBaseline="middle";
    ctx.textAlign="center";
    ctx.lineJoin="round";
    ctx.lineWidth=Math.min(20,2*size*outlineWidth/Math.max(0.00001,fontSize));
    ctx.strokeStyle=outlineColor;
    ctx.fillStyle=color;
    lines.forEach((line,i)=>{
      const args=[line,canvas.width/2,i*120+60,canvas.width-2*margin];
      if (outlineWidth) ctx.strokeText(...args);
      ctx.fillText(...args);
    });
    const texture=new CanvasTexture(canvas);
    texture.colorSpace=SRGBColorSpace;
    return texture;
  },[text,fontSize,color,maxWidth,outlineColor,outlineWidth]);
  useEffect(()=>()=>canvasMap.dispose(),[canvasMap]);
  if (!text || !(fontSize>0)) return null;
  const w=fontSize*canvasMap.image.width/96,h=fontSize*canvasMap.image.height/96;
  const anchor=anchorX==="left"?0:anchorX==="right"?1:0.5;
  const vertical=anchorY==="bottom"?0:anchorY==="top"?1:0.5;
  if (rotation) return <mesh position={position} rotation={rotation} raycast={()=>null}>
    <planeGeometry args={[w,h]}/>
    <meshBasicMaterial map={canvasMap} toneMapped={false} transparent depthWrite={false}/>
  </mesh>;
  return <sprite position={position} scale={[w,h,1]} center={[anchor,vertical]} raycast={()=>null}>
    <spriteMaterial map={canvasMap} toneMapped={false} transparent depthWrite={false}/>
  </sprite>;
}
