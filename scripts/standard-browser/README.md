# Local simulation browser checks

Run from the project root after a local build. Use the repository's Playwright dependency with a locally installed Chromium. The preview server must handle SPA routes and listen on loopback. Set ESBIKO_TEST_BASE_URL to its HTTP origin. The scripts block third-party requests, WebSockets and service workers. A static local server with a restrictive Content Security Policy provides a second network boundary.

```sh
export ESBIKO_TEST_BASE_URL=http://127.0.0.1:4216
export LAB_OUTPUT="$PWD/artifacts/standard-browser"
node scripts/standard-browser/run.mjs --standalone --compact
node scripts/standard-browser/mobile.mjs --standalone
python3 scripts/standard-browser/summarize.py "$LAB_OUTPUT"
node scripts/standard-browser/frames.mjs
```

Keep a different output directory for every sweep. Each lab writes its own JSON file as it finishes. The aggregate results file is updated after each row.

- By default the runner opens the MCP embed. `--standalone` opens the ordinary simulation route with `?labPrivate=1`. `--baseline` skips the new shared lab controls.
- Two queues process 2D and 3D routes separately. Set `LAB_WORKERS=1` to serialize all routes. The page watchdog defaults to 60000 milliseconds. Use `LAB_TIMEOUT_MS` to adjust it and set a process timeout in CI.
- On desktop the runner opens the guide, changes the reference input with the keyboard, checks the result against the declared calculation and saves the observation. It tries a live snapshot when a reader appears. On the same page resized to 390 × 844 it reopens the guide, checks the saved row and closes the dialog. This shared-code check catches wiring errors. It cannot validate the physics independently.
- The default interaction uses mouse and keyboard. In compact mode a real mouse opens the guide and keyboard events move the slider. Navigation inside the guide uses native DOM button activation. The compact runner also disables 2D canvas acceleration. WebGL uses SwiftShader.
- The separate mobile script starts a fresh touch-enabled mobile context per test. It checks the evolution timeline, wave tank touch coordinates, projectile graph reachability and the geology stage. It cannot establish performance on mobile hardware.
- Pixel variation is a diagnostic. WebGL may discard the back buffer. The optional frames script reads the composited center of uncertain canvases, including overlays, from an in-memory screenshot after a delay. SVG, iframe and text activities may lack a visible canvas entirely. Route passes still require manual review of flags, local visibility, reading availability and interaction coverage.

For an isolated repeat, supply explicit lab IDs. Keep routes and builds identical. Summarizing does not erase failed attempts. The latest explicit attempt determines the reported status even when a previous attempt passed.

```sh
LAB_WORKERS=1 LAB_OUTPUT="$LAB_OUTPUT/retry" node scripts/standard-browser/run.mjs --standalone --compact physics.mechanics.simple-pendulum
python3 scripts/standard-browser/summarize.py "$LAB_OUTPUT" retry
```
