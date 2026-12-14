import {useRef} from "react";
import {useFrame,useLoader} from "@react-three/fiber";
import {TextureLoader,AdditiveBlending} from "three";

// Position in world space gives the direction to the Sun at the origin.
function nightSide(shader){
  const varying="varying float night;\n";
  shader.vertexShader=varying+shader.vertexShader.replace("#include <project_vertex>",`
    vec3 world=(modelMatrix*vec4(position,1.)).xyz;
    night=smoothstep(-0.15,0.25,dot(normalize(mat3(modelMatrix)*normal),normalize(world)));
    #include <project_vertex>`);
  shader.fragmentShader=varying+shader.fragmentShader.replace("#include <opaque_fragment>",`
    outgoingLight*=night;
    #include <opaque_fragment>`);
}
export default function EarthLayers({radius,clock}){
  const clouds=useRef();
  const [night,mask]=useLoader(TextureLoader,["/textures/earth/night.jpg","/textures/earth/clouds.jpg"]);
  useFrame(()=>{clouds.current.rotation.y=clock.current.phaseSeconds*0.013;});
  return <>
    <mesh>
      <sphereGeometry args={[radius*1.001,64,48]}/>
      <meshBasicMaterial map={night} onBeforeCompile={nightSide} transparent depthWrite={false} blending={AdditiveBlending}/>
    </mesh>
    <mesh ref={clouds}>
      <sphereGeometry args={[radius*1.009,64,48]}/>
      <meshStandardMaterial alphaMap={mask} transparent opacity={0.63} depthWrite={false}/>
    </mesh>
  </>;
}
