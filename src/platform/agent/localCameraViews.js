// Local view handles expire on unmount. This never publishes session snapshots.
import { createThreeOrbitCameraAdapter } from "./threeOrbitCameraAdapter.js";
import { validateCameraCommand } from "./cameraCommandContract.js";

const views = new Map();
let sequence = 0;
export function registerLocalCamera({camera, controls, live, invalidate, busy}) {
  if (!camera || !controls) return () => {};
  const id = ++sequence;
  const adapter = createThreeOrbitCameraAdapter({camera,controls});
  views.set(id, {camera,controls,live,invalidate,busy,adapter});
  return () => views.delete(id);
}

export function readLocalCameras() {
  const rows = [];
  for (const [id,view] of views) {
    if (!view.live()) continue;
    const { camera, controls } = view;
    rows.push({id, ...view.adapter.read(), near:camera.near, far:camera.far,
      fov:camera.isPerspectiveCamera ? camera.fov : null,
      busy:controls.enabled === false || Boolean(view.busy?.()),
      zoom:camera.zoom, canZoom:controls.enableZoom !== false,
      canOrbit:controls.enableRotate !== false });
  }
  return rows;
}

export function commandLocalCamera(id, input) {
  const command = validateCameraCommand(input);
  const view = views.get(id);
  if (!view || !view.live()) throw Error("Camera is not connected.");
  const { controls, adapter } = view;
  if (controls.enabled === false || view.busy?.()) throw Error("Camera is busy.");
  if (!["zoom","orbit","reset"].includes(command.action)) throw Error("Unsupported local action.");
  if (command.action === "zoom" && controls.enableZoom === false) throw Error("Zoom disabled.");
  if (command.action === "orbit" && controls.enableRotate === false) throw Error("Orbit disabled.");
  // Follow the same camera ownership handoff as a pointer drag. This keeps
  // orbit tracking from immediately undoing a keyboard adjustment.
  controls.dispatchEvent?.({type:"start"});
  try { adapter[command.action](command); }
  finally { controls.dispatchEvent?.({type:"end"}); }
  view.invalidate?.();
  return adapter.read();
}
