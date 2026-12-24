/* eslint-env node */

export const GENERIC_SIMULATION_WIDGET_URI =
  "ui://esbiko/simulation-shell-v3.html";

export const GENERIC_SIMULATION_WIDGET_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Esbiko Science Lab</title>
  <style>
    :root {
      color-scheme: light dark;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    * { box-sizing: border-box; }
    body { margin: 0; background: transparent; }
    .app { display: grid; gap: 10px; padding: 10px; }
    .header {
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 12px;
      border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
      border-radius: 12px;
      padding: 10px 12px;
    }
    .name { font-weight: 750; font-size: 16px; }
    .meta { margin-top: 3px; font-size: 12px; opacity: .7; }
    .badge {
      border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
      border-radius: 999px;
      padding: 4px 8px;
      font-size: 11px;
      white-space: nowrap;
    }
    .frame-shell {
      overflow: hidden;
      border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
      border-radius: 14px;
      min-height: 320px;
      background: #020617;
    }
    iframe { display: block; width: 100%; height: 620px; border: 0; background: #020617; }
    @media (max-width: 600px) {
      .app { padding: 4px; }
      iframe { height: min(620px, 75dvh); min-height: 320px; }
      .header { flex-wrap: wrap; }
    }
    .status { font-size: 12px; opacity: .72; }
  </style>
</head>
<body>
  <main class="app">
    <section class="header">
      <div>
        <div id="name" class="name">Esbiko Science Lab</div>
        <div id="description" class="meta">Waiting for simulation…</div>
      </div>
      <div id="level" class="badge">Interactive lab</div>
    </section>
    <div id="status" class="status">Preparing interactive simulation…</div>
    <section class="frame-shell">
      <iframe
        id="simulation-frame"
        title="Esbiko interactive science simulation"
        allow="autoplay; fullscreen"
        allowfullscreen
      ></iframe>
    </section>
  </main>
  <script>
    const $ = (id) => document.getElementById(id);

    let connectedSession = null, inline = null, activeSource = null;
    function render(data) {
      const simulation = data?.simulation || data;
      const parameters = data?.parameters || null;
      const launchQuery = data?.launchQuery || null;
      if (!simulation?.runUrl) return;
      const source = JSON.stringify([simulation.id,data.remoteSession?.sessionId,parameters,launchQuery]);
      if (source===activeSource) return;
      if (data.remoteSession?.sessionId && data.remoteSession.sessionId===connectedSession) return;
      if (window.esbikoRemoteRetry) clearInterval(window.esbikoRemoteRetry);
      inline?.destroy();
      inline = null;
      activeSource=source;
      connectedSession=data.remoteSession?.sessionId||null;

      $("name").textContent = simulation.name || simulation.id || "Esbiko Science Lab";
      $("description").textContent =
        simulation.description || "Interactive scientific simulation powered by Esbiko.";
      $("level").textContent = "Interactive lab";
      $("status").textContent = "Explore the lab below. Change a variable and compare what happens.";

      const frame = $("simulation-frame");
      const nativeSpring = simulation.id === "physics.mechanics.spring-mass" &&
        (!connectedSession || data.capabilities?.adapterVersion === "esbiko-spring-session.v1");
      if (nativeSpring && typeof esbikoSimulationApp !== "undefined") {
        frame.closest(".frame-shell").hidden = true;
        frame.removeAttribute("src");
        $("level").textContent = connectedSession ? "Server model" : "Preview";
        $("description").textContent = "Positive displacement points down from equilibrium.";
        inline = esbikoSimulationApp.mountSpring(data);
        return;
      }
      frame.closest(".frame-shell").hidden = false;
      const url = new URL(simulation.runUrl);
      if (!(url.origin === "https://www.esbiko.com" || url.origin === "https://esbiko.com" ||
        (url.origin === location.origin && ["127.0.0.1","localhost"].includes(url.hostname)))) {
        $("status").textContent = "Unsupported simulation address.";
        return;
      }
      url.searchParams.set("embed", "mcp-app");

      // Browser-backed sessions receive initialization exactly once via the private log.
      if (!(data.remoteSession && simulation.execution === "browser") && parameters && typeof parameters === "object") {
        Object.entries(parameters).forEach(([key, value]) => {
          if (value !== undefined && value !== null) {
            url.searchParams.set("mcp." + key, String(value));
          }
        });
      }

      if (launchQuery && typeof launchQuery === "object") {
        Object.entries(launchQuery).forEach(([key, value]) => {
          if (value !== undefined && value !== null && value !== "") {
            url.searchParams.set(key, String(value));
          }
        });
      }

      const remote = data?.remoteSession;
      if (window.esbikoRemoteRetry) clearInterval(window.esbikoRemoteRetry);
      if (remote?.sessionId && remote?.token && /^[a-f0-9]{64}$/.test(remote.token)) {
        $("level").textContent = simulation.execution==="browser"?"Browser model":"Server model";
        $("status").textContent = "Connecting to your private session…";
        url.searchParams.set("remoteSessionId", remote.sessionId);
        const targetOrigin = new URL(simulation.runUrl).origin;
        const message = {type:"esbiko-control-session-v1",sessionId:remote.sessionId,token:remote.token};
        const deliver = () => frame.contentWindow?.postMessage(message,targetOrigin);
        frame.addEventListener("load",deliver,{once:true});
        let retries=0;
        window.esbikoRemoteRetry=setInterval(()=>{
          if(++retries>60){clearInterval(window.esbikoRemoteRetry);return;}
          deliver();
        },500);

      }
      frame.src = url.toString();
    }

    /* ESBIKO_APP_START */
    render(window.openai?.toolOutput);
    window.addEventListener("openai:set_globals", event => {
      const output = event.detail?.globals?.toolOutput;
      if (output) render(output);
    });

    window.addEventListener("message", (event) => {
      const frame=$("simulation-frame");
      const target=frame?.src?new URL(frame.src).origin:null;
      if (!inline && target && event.source === frame.contentWindow && event.origin===target &&
          (event.data?.type==="esbiko-control-attached-v1"||event.data?.type==="esbiko-control-status-v1") &&
          connectedSession && event.data.sessionId===connectedSession) {
        const {revision,phase}=event.data;
        if(event.data.type==="esbiko-control-attached-v1")clearInterval(window.esbikoRemoteRetry);
        $("status").textContent = phase==="closed"?"Session unavailable. Start a new private session.":
          phase==="reconnecting"?"Reconnecting to your private session…":
          phase==="failed"?"The lab rejected a command. Check its parameters or reset.":
          "Session connected"+(Number.isSafeInteger(revision)?" · revision "+revision:"");
      }
    });
  </script>
</body>
</html>`;
