import {useFrame} from "@react-three/fiber";
import {useMemo} from "react";
import {AdditiveBlending} from "three";

export default function Corona({radius,clock}) {
  const uniforms=useMemo(()=>({time:{value:0}}),[]);
  useFrame(()=>{uniforms.time.value=clock.current.phaseSeconds;});
  return <mesh scale={radius*1.6}>
    <sphereGeometry args={[1,64,48]}/>
    <shaderMaterial transparent depthWrite={false} blending={AdditiveBlending} uniforms={uniforms}
      vertexShader={`varying vec3 n;
        void main(){n=normalMatrix*normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
      fragmentShader={`varying vec3 n;
        uniform float time;
        void main(){
          vec2 p=normalize(n).xy;
          float a=atan(p.y,p.x);
          float d=length(p)-.625;
          float ray=.5+.25*sin(19.*a+time)+.25*sin(31.*a-time*.55);
          float glow=exp(-max(d,0.)*(12.-6.*ray))*smoothstep(-.12,.02,d)*(1.-smoothstep(.27,.37,d));
          gl_FragColor=vec4(1.,.42,.07,glow*.68);
        }`}/>
  </mesh>;
}
