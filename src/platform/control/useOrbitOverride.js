import {useEffect,useRef} from "react";
import {subscribeCameraSnapshot} from "../agent/cameraSessionBus.js";

// Suspend the tracking controller before the same frame that applies a manual
// orbit. Initial sync and ordinary play/pause updates must not lock the camera.
export function useOrbitOverride(){
  const override=useRef(false);
  useEffect(()=>subscribeCameraSnapshot(camera=>{
    override.current=camera?.manualOrbit===true;
  }),[]);
  return override;
}
