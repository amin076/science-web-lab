import { validateCameraCommand } from "../../../../../../platform/agent/cameraCommandContract.js";

const failure = (code, message) => Object.assign(new Error(message), { code });

// Tool registration and the first THREE renderer frame have distinct lifetimes.
// Each mount owns one bridge. No polling, simulated camera, or command retries.
export function createSolarCameraBridge({ available, isTouring, timeoutMs = 30000 }) {
  let mounted = false;
  let binding = null;
  let generation = 0;
  const waiting = new Set();

  const unavailable = () => {
    if (!mounted) return failure("CAMERA_DETACHED", "This Solar System view is no longer mounted");
    if (!available) return failure("CAMERA_UNSUPPORTED", "The orbit map has no 3D camera");
    if (isTouring()) return failure("CAMERA_BUSY", "Stop cinematic tour before controlling camera");
    return null;
  };
  const timeout = () => failure("CAMERA_TIMEOUT", "No camera frame arrived before the deadline");
  const cancelWaiting = error => {
    for (const entry of waiting) entry.cancel(error);
  };

  function mount() {
    mounted = true;
    return () => {
      mounted = false;
      binding = null;
      cancelWaiting(unavailable());
    };
  }

  function attach(controller, isLive) {
    const current = { controller, isLive };
    binding = current;
    generation += 1;
    // Let this frame finish applying its target before reading or changing it.
    queueMicrotask(() => {
      if (current !== binding) return;
      for (const entry of waiting) entry.release(current);
    });
    // A delayed cleanup from a previous Suspense boundary must not clear a new binding.
    return () => { if (binding === current) binding = null; };
  }

  async function execute(input) {
    const command = validateCameraCommand(input);
    const error = unavailable();
    if (error) throw error;
    let active = binding;
    if (!active) {
      if (waiting.size >= 16) throw failure("CAMERA_BUSY", "Too many camera commands waiting");
      const deadline = performance.now() + timeoutMs;
      active = await new Promise((resolve, reject) => {
        const remove = () => {
          waiting.delete(entry);
          clearTimeout(timer);
        };
        const entry = {
          release(current) { remove(); resolve(current); },
          cancel(reason) { remove(); reject(reason); },
        };
        const timer = setTimeout(() => entry.cancel(timeout()), timeoutMs);
        waiting.add(entry);
      });
      // A busy renderer can delay the timer callback beyond its deadline.
      if (performance.now() >= deadline) throw timeout();
    }
    const blocked = unavailable();
    if (blocked) throw blocked;
    if (active !== binding || !active.isLive()) {
      throw failure("CAMERA_DETACHED", "The camera or its rendering context has changed");
    }
    return active.controller(command);
  }

  function status() {
    const state = !mounted ? "detached" : !available ? "unsupported" : isTouring() ? "tour" :
      binding?.isLive() ? "ready" : "warming";
    return { state, generation, waiting: waiting.size };
  }
  function onTourStart() {
    cancelWaiting(failure("CAMERA_BUSY", "Cinematic tour took control of the camera"));
  }
  return { mount, attach, execute, status, onTourStart };
}
