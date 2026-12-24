import { useEffect, useRef, useState } from "react";
import "./Capture.css";

const seconds = 30, fps = 24, byteLimit = 64 * 1024 * 1024;
const types = ["video/webm;codecs=vp8", "video/webm", "video/mp4"];

function visibleSurfaces(root) {
  if (!root) return [];
  return [...root.querySelectorAll("canvas")].map(canvas => {
    if (!canvas.width || !canvas.height || canvas.closest("[hidden]")) return null;
    if (canvas.checkVisibility && !canvas.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    const box = canvas.getBoundingClientRect();
    let top = Math.max(0, box.top), left = Math.max(0, box.left);
    let bottom = Math.min(innerHeight, box.bottom), right = Math.min(innerWidth, box.right);
    for (let p = canvas; p; p = p.parentElement) {
      const css = getComputedStyle(p);
      if (css.display === "none" || css.visibility === "hidden" || Number(css.opacity) === 0) return null;
      if (css.overflow !== "visible") {
        const bounds = p.getBoundingClientRect();
        if (css.overflowX !== "visible") { left = Math.max(left, bounds.left); right = Math.min(right, bounds.right); }
        if (css.overflowY !== "visible") { top = Math.max(top, bounds.top); bottom = Math.min(bottom, bounds.bottom); }
      }
      if (p === root) break;
    }
    if (right - left < 2 || bottom - top < 2) return null;
    return { canvas, area: (bottom - top) * (right - left), width: canvas.width, height: canvas.height };
  }).filter(Boolean).sort((a,b) => b.area - a.area);
}

function useSurfaces(rootRef) {
  const [surfaces, setSurfaces] = useState([]);
  const [choice, choose] = useState(null);
  useEffect(() => {
    let frame = 0;
    const inspect = () => {
      frame = 0;
      const found = visibleSurfaces(rootRef.current);
      setSurfaces(prev => prev.length === found.length && prev.every(({ canvas, width, height }, i) =>
        canvas === found[i].canvas && width === found[i].width && height === found[i].height) ? prev : found);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(inspect); };
    const select = event => {
      if (event.target instanceof HTMLCanvasElement && rootRef.current?.contains(event.target)) choose(event.target);
    };
    // A lazy route may attach its first canvas after the control panel has mounted.
    const poll = setInterval(schedule, 1000);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("pointerdown", select, true);
    schedule();
    return () => {
      clearInterval(poll);
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("pointerdown", select, true);
    };
  }, [rootRef]);
  const active = surfaces.find(s => s.canvas === choice) || surfaces[0];
  return { surfaces, active, choose };
}

function stopTracks(stream) {
  stream?.getTracks().forEach(track => track.stop());
}

function release(task) {
  if (!task) return;
  clearInterval(task.timer);
  clearTimeout(task.timeout);
  task.cancel?.();
  const recorder = task.recorder;
  if (recorder) {
    recorder.ondataavailable = recorder.onerror = recorder.onstop = null;
    if (recorder.state !== "inactive") {
      try { recorder.stop(); } catch { /* The source track may already be gone. */ }
    }
  }
  stopTracks(task.stream);
}

// A WebGL back buffer may already have been discarded when a button is clicked.
// Copy a presented frame when available, without changing the renderer or its flags.
async function copyFrame(task) {
  const { canvas } = task;
  const copy = document.createElement("canvas");
  copy.width = canvas.width;
  copy.height = canvas.height;
  const ctx = copy.getContext("2d");
  if (!ctx) throw new Error("No 2D image encoder available.");
  if (canvas.captureStream) {
    const video = document.createElement("video");
    try {
      task.stream = canvas.captureStream(10);
      video.muted = true;
      video.playsInline = true;
      video.srcObject = task.stream;
      const ready = await new Promise(resolve => {
        task.cancel = () => resolve(false);
        task.timeout = setTimeout(task.cancel, 3000);
        video.onloadeddata = () => resolve(true);
        video.play().catch(task.cancel);
        task.stream.getVideoTracks()[0]?.requestFrame?.();
      });
      if (ready) ctx.drawImage(video, 0, 0, copy.width, copy.height);
      else ctx.drawImage(canvas, 0, 0);
    } finally {
      clearTimeout(task.timeout);
      task.cancel = null;
      video.pause();
      video.srcObject = null;
      stopTracks(task.stream);
    }
  } else ctx.drawImage(canvas, 0, 0);
  const pixels = ctx.getImageData(0,0,copy.width,copy.height).data;
  let visible = false;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) { visible = true; break; }
  if (!visible) throw new Error("No visible frame available. Start the simulation and try again.");
  return new Promise(resolve => copy.toBlob(resolve, "image/png"));
}

function CaptureSession({ rootRef, id, onRecordingChange }) {
  const { surfaces, active, choose } = useSurfaces(rootRef);
  const [phase, setPhase] = useState("idle");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const current = useRef(null);
  const notify = useRef(onRecordingChange);
  useEffect(() => { notify.current = onRecordingChange; }, [onRecordingChange]);
  useEffect(() => () => {
    const task = current.current;
    current.current = null;
    release(task);
    if (task?.recorder) notify.current?.(false);
  }, []);
  useEffect(() => () => {
    if (result) {
      URL.revokeObjectURL(result.url);
      URL.revokeObjectURL(result.metadataUrl);
    }
  }, [result]);

  function finish(task, blob, message) {
    if (current.current !== task) return;
    current.current = null;
    release(task);
    if (task.recorder) notify.current?.(false);
    setPhase("idle");
    if (message || !blob?.size) {
      setError(message || "The browser returned no media. Try again while the simulation is moving.");
      return;
    }
    const extension = task.recorder ? (blob.type.includes("mp4") ? "mp4" : "webm") : "png";
    const stem = String(id).replace(/[^a-z0-9.-]/gi, "_") + "-" + task.startedAt.replace(/[:.]/g, "-");
    const metadata = {
      format: "esbiko.capture.v1", id, file: stem + "." + extension, mimeType: blob.type,
      bytes: blob.size, startedAt: task.startedAt, surface: task.index, width: task.width, height: task.height,
      elapsedWallMs: task.recorder ? task.elapsedMs ?? Math.round(performance.now() - task.start) : null,
      requestedFps: task.recorder ? fps : null, audio: false, source: "canvas-only",
    };
    const details = new Blob([JSON.stringify(metadata, null, 2)], { type: "application/json" });
    setResult({ media: task.recorder ? "video" : "image", stem, metadata, url: URL.createObjectURL(blob),
      metadataUrl: URL.createObjectURL(details) });
  }

  function stop(task) {
    if (!task || current.current !== task || task.recorder?.state !== "recording") return;
    setPhase("saving");
    clearInterval(task.timer);
    clearTimeout(task.timeout);
    task.elapsedMs = Math.round(performance.now() - task.start);
    task.timeout = setTimeout(() => finish(task, null, "The encoder did not finish in time."), 8000);
    task.recorder.stop();
  }
  useEffect(() => {
    const onHide = () => {
      if (document.hidden && current.current?.recorder) stop(current.current);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  });
  async function begin(record) {
    if (current.current) return;
    const canvas = active?.canvas;
    const index = visibleSurfaces(rootRef.current).findIndex(s => s.canvas === canvas);
    if (index < 0) return setError("Canvas changed. Choose a visible canvas and try again.");
    if (canvas.width * canvas.height > 16777216) return setError("Canvas too large. Use a smaller view.");
    const task = { canvas, index: index + 1, width: canvas.width, height: canvas.height,
      startedAt: new Date().toISOString(), start: performance.now() };
    current.current = task;
    setElapsed(0);
    setError("");
    setPhase(record ? "recording" : "snapshot");
    try {
      if (!record) {
        finish(task, await copyFrame(task));
        return;
      }
      const mimeType = types.find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error("No local WebM or MP4 encoder available.");
      task.stream = canvas.captureStream(fps);
      const recorder = new MediaRecorder(task.stream, { mimeType });
      task.recorder = recorder;
      const chunks = [];
      let bytes = 0;
      recorder.ondataavailable = ({ data }) => {
        if (current.current !== task || !data.size) return;
        bytes += data.size;
        if (bytes > byteLimit) return finish(task, null, "Recording exceeded 64 MiB. Use a shorter clip.");
        chunks.push(data);
      };
      recorder.onstop = () => finish(task, new Blob(chunks, { type: chunks[0]?.type || recorder.mimeType }));
      recorder.onerror = () => finish(task, null, "The browser could not encode this canvas.");
      recorder.start(500);
      task.stream.getVideoTracks()[0]?.requestFrame?.();
      notify.current?.(true);
      task.timeout = setTimeout(() => stop(task), seconds * 1000);
      task.timer = setInterval(() => {
        if (!canvas.isConnected || !rootRef.current?.contains(canvas) ||
            canvas.width !== task.width || canvas.height !== task.height) return stop(task);
        setElapsed(Math.floor((performance.now() - task.start) / 1000));
      }, 250);
    } catch (e) {
      finish(task, null, e.name === "SecurityError" ? "This canvas contains media that the browser cannot export." :
        e.message || "Capture unavailable in this browser.");
    }
  }
  const busy = phase !== "idle";
  const videoAvailable = !!active?.canvas.captureStream && typeof MediaRecorder !== "undefined" &&
    types.some(type => MediaRecorder.isTypeSupported?.(type));
  return (
    <section className="lab-capture" data-testid="lab-capture" aria-label="Canvas capture">
      <h3>Capture the experiment</h3>
      <p>Only the selected canvas is saved. No microphone, audio, page controls or uploads. Start motion before recording. Closing the panel keeps recording.</p>
      {active ? (
        <label>Source canvas
          <select value={surfaces.indexOf(active)} disabled={busy}
            onChange={event => choose(surfaces[Number(event.target.value)].canvas)}>
            {surfaces.map(({ width, height }, i) => <option key={i} value={i}>Canvas {i+1} · {width} × {height}</option>)}
          </select>
        </label>
      ) : <p role="status">No visible canvas. Scroll the experiment into view or open a canvas simulation.</p>}
      <div className="lab-capture-actions">
        <button type="button" data-testid="lab-capture-image" disabled={!active || busy} onClick={() => begin(false)}>Take image</button>
        {phase === "recording" ?
          <button type="button" data-testid="lab-capture-stop" className="lab-capture-stop" onClick={() => stop(current.current)}>Stop recording</button> :
          <button type="button" data-testid="lab-capture-start" disabled={busy || !videoAvailable} onClick={() => begin(true)}>Record video</button>}
      </div>
      <p role="status">{phase === "recording" ? "Recording · " + elapsed + " / " + seconds + " s" :
        busy ? "Preparing local media…" : active && !videoAvailable ? "Video recording is unavailable in this browser." :
        "Up to 30 seconds and 64 MiB. Save the preview before leaving this lab."}</p>
      {error && <p role="alert">{error}</p>}
      {result && <div className="lab-capture-preview">
        {result.media === "video" ?
          <video data-testid="lab-capture-video" key={result.url} controls muted playsInline src={result.url} /> :
          <img alt="Last captured experiment" src={result.url} />}
        <p>{result.metadata.width} × {result.metadata.height} · {Math.ceil(result.metadata.bytes / 1024)} KiB
          {result.media === "video" && " · " + (result.metadata.elapsedWallMs/1000).toFixed(1) + " s wall time"}</p>
        <div className="lab-capture-actions">
          <a data-testid="lab-capture-save" href={result.url} download={result.metadata.file}>Save {result.media}</a>
          <a data-testid="lab-capture-details" href={result.metadataUrl} download={result.stem + ".json"}>Save metadata</a>
          <button type="button" onClick={() => setResult(null)}>Discard</button>
        </div>
      </div>}
    </section>
  );
}

export default function Capture(props) {
  return <CaptureSession key={props.id} {...props} />;
}
