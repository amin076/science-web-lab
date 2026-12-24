// Decoder assets ship with the pinned Three.js distribution. Let Vite fingerprint
// each one, then resolve the original filenames only inside this loader's manager.
import { useGLTF } from "@react-three/drei";
import { LoadingManager } from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import wasm from "../../../node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url";
import wrapper from "../../../node_modules/three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url";
import javascript from "../../../node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.js?url";
const assets=new Map([
  ["draco_decoder.wasm",wasm],
  ["draco_wasm_wrapper.js",wrapper],
  ["draco_decoder.js",javascript],
]);
const manager=new LoadingManager().setURLModifier(url=>{
  if (!assets.has(url)) throw Error("Unknown Draco decoder asset");
  return assets.get(url);
});
const draco=new DRACOLoader(manager).setWorkerLimit(2);
const extend=loader=>loader.setDRACOLoader(draco);
export function useLocalGLTF(path) {
  return useGLTF(path,false,true,extend);
}
useLocalGLTF.preload=path=>useGLTF.preload(path,false,true,extend);
if (import.meta.hot) import.meta.hot.dispose(()=>draco.dispose());
