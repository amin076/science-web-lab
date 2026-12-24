import { useEffect, useRef, useState } from "react";
import { useRemoteSimulationSession } from "@/platform/control/useRemoteSimulationSession.js";
import { publishCameraSnapshot, clearCameraSnapshot } from "@/platform/agent/cameraSessionBus.js";

// The service owns time. An agent's play flag must never start a second clock
// here. Only a local press on Start drives a bounded series of explicit ticks.
export function useSpringSession(onState) {
  const [revision, setRevision] = useState(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(null);
  const edits = useRef(null);
  const tick = useRef(null);
  const remaining = useRef(0);
  const previousCamera = useRef(null);
  const stop = () => {
    clearTimeout(tick.current);
    remaining.current = 0;
  };

  const session = useRemoteSimulationSession(snapshot => {
    if (snapshot.execution !== "server" || !snapshot.state?.initial || !snapshot.state?.parameters) {
      throw Object.assign(new Error("Reopen the spring session"), { status: 409 });
    }
    onState(snapshot);
    setRevision(snapshot.revision);
    setError("");
    const camera = snapshot.camera;
    const prior = previousCamera.current;
    if (camera && (!prior || camera.x !== prior.x || camera.y !== prior.y || camera.zoom !== prior.zoom)) {
      publishCameraSnapshot({ revision: snapshot.revision, camera: { ...camera, plane: true } });
      previousCamera.current = camera;
    }
    clearTimeout(tick.current);
    if (!snapshot.running) stop();
    else if (remaining.current > 0) {
      tick.current = setTimeout(() => {
        if (!remaining.current) return;
        if (document.hidden || --remaining.current === 0) send("pause");
        else send("advance", { seconds: 0.5 });
      }, 500);
    }
  }, undefined, stop);

  useEffect(() => {
    if (!session.requested) return;
    return () => {
      stop();
      clearTimeout(edits.current);
      clearCameraSnapshot();
    };
  }, [session.requested]);

  function send(action, args) {
    if (action !== "advance") stop();
    if (action === "play") remaining.current = 21; // at most ten simulated seconds
    return session.command(action, args).catch(() => {
      stop();
      setError("Command unconfirmed. Check the session status and retry.");
    });
  }

  // Coalesce slider input before sending a command. Drafts are confined to
  // form controls and cannot appear as actual model readings.
  useEffect(() => {
    if (!draft) return;
    edits.current = setTimeout(() => {
      setDraft(null);
      send("configure", { parameters: draft });
    }, 200);
    return () => clearTimeout(edits.current);
  }, [draft]);

  return {
    ...session, revision, error, draft, send,
    change: key => value => setDraft(current => ({ ...current, [key]: value })),
  };
}
