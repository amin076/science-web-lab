# Controlling a lab from an MCP host

For each lab, call `list_science_simulations` and `get_simulation_control_schema` with the public simulation ID. Use the advertised parameter types and tool names. An `open_science_simulation` preview cannot receive later session commands. Start a private session with `create_simulation_session` and keep that same widget open. Keep the session ID and token in tool arguments only.

## Two execution paths

* In `model` sessions, the service runs a checkpointable engine. The model state and the visible client's acknowledgement are separate.
* In `browser-model` sessions, the connected lab runs its own native engine. The service stores an ordered set of requests and the most recent reports. A successful write means the command is queued. Wait for a read with the desired revision, `delivery=observed` and the relevant fields in `state`. Inspect the reported values, including units and clamping, before answering the user. Camera targets alone do not prove a 3D animation finished.

Use `expectedRevision` for changes and a consistent `requestId` when offered. Poll with a short delay and a bounded timeout. If a read shows a different revision, reconcile it before sending another change. A hidden or unloaded view can leave delivery pending. Reopen the panel if it becomes stale (30 seconds) and surface any failure. Never substitute the requested values for a measurement. A new session creates an independent experiment. Close it when the user is finished.

## Spring panel in chat

The spring uses a server clock. Its exact solution uses displacement from equilibrium with the positive axis down. The server returns an initial snapshot with the session. The bundled v3 panel draws it without loading the lab website. Existing v1 and v2 resource requests also receive the updated bundle. Clients that cache the old resource may require a tool refresh. Older browser-only spring sessions cannot be resumed with this model version.

Play enables the running flag. Send explicit advances of at most two seconds each, pause, and read the resulting revision. This works even when the chat host exposes tools without rendering an app. In an interactive host, the panel reads through the MCP Apps bridge, refreshes periodically while visible, and stops automatic reads after inactivity or repeated errors. Sync reads again. The Run and step buttons commit one bounded interval per click. Animation replays a completed interval. A standalone preview has no session.

## Example sequence

1. Create a visible session for `physics.mechanics.spring-mass`. Wait for revision 0.
2. Configure `{"mass":2,"k":30,"displacement":2,"velocity":0,"damping":0}`. Verify revision 1, the five measured inputs and a stopped state.
3. Advance by 0.25 seconds. Read the displacement and velocity at revision 2. Compare them to the expected undamped motion allowing for numerical integration error.
4. If needed, step, play or pause the same session. Observe the matching revision after each operation.

## Limits

The browser model log holds at most 80 changes. A supported advance is at most two simulation seconds and a step represents 1/60 second. Playback samples are sparse client reports (last 12). Reopening reconstructs commands and cannot reproduce free-running wall time or unrecorded manual actions. Static labs support configuration and readback without invented time controls. Model-specific reset behavior and units are in the descriptor. Camera zoom in a plane changes the display, not scientific coordinates. Local device permissions, audible output and screen capture stay under user control.

## Regression checks

From the repository root with the project and Functions dependencies installed, run the model service tests and build the site. Serve the build with SPA fallback on loopback and point BASE_URL at it. Use Chromium with the Playwright version from the project. Run the two browser suites in separate processes and output directories.

```sh
node scripts/test-spring-session.mjs
# With the same Functions dev dependencies as the deployment job
node scripts/build-mcp-sdk-diagnostic.mjs
node scripts/test-inline-spring.mjs
node scripts/test-browser-model-contract.mjs
node scripts/test-session-recovery.mjs
npm run build
BASE_URL=http://127.0.0.1:4173 LAB_OUTPUT=artifacts/spring LAB_SPRING=1 node scripts/test-live-native-browser.mjs
BASE_URL=http://127.0.0.1:4173 LAB_OUTPUT=artifacts/browser node scripts/test-live-native-browser.mjs
BASE_URL=http://127.0.0.1:4173 LAB_OUTPUT=artifacts/numeric LAB_NUMERICAL=1 node scripts/test-live-native-browser.mjs
```

The browser checks run the MCP handler, an in-memory session store, the widget shell with an injected host result and the actual lab bundle. They do not establish that a specific ChatGPT client has mounted its widget. The quantitative checks cover a series circuit with 1 Ω source resistance, an undamped spring, approaching and receding sound, and the inverse-square force.
