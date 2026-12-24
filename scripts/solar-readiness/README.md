# Local view and renderer verification

## Cold solar camera

The first package recorded a rejected camera read in Solar System V1 and successful later runs. Two independent issues were reproduced here.

* Registering the tool and producing the first usable frame are separate events. On the first package build, an immediate read during registration failed for V1 and V2. In `baseline.json`, `pass` in baseline mode means that the diagnostic received an intelligible result. The actual camera result is `events[0].result.ok`, false in both cases.
* The older test used an async predicate in `waitForFunction`. With this installed browser driver the small predicate probe returned false after one invocation. A resolved wait did not demonstrate camera readiness. The old trace alone cannot establish the exact timing of either event.

Both solar routes use one component. It now binds a real controller on the first controls frame. A validated call issued before that frame waits in a bounded per-mount queue. Up to 16 commands can wait. The deadline is 30 seconds per call. The first 8-second version timed out on V1 during concurrent software rendering. Timed-out writes are discarded. A tour, an unmount or a replacement can cancel stale work. A map without a 3D renderer rejects camera commands. The state exposes camera status separately from tool registration.

`browser.mjs` collects actual registered page tools via a test host under Chromium. It requests a read immediately upon registration, with no retry. It checks paused state, a live WebGL2 context, an actual 1.5× zoom and a second read. It also records the async predicate probe. It uses software rendering on loopback and cannot establish performance on a phone, native browser support for WebMCP or a connected ChatGPT session.

## Manual views

* The 3D controls use an attached OrbitControls instance. The controls panel has an independent local binding. It respects disabled controls and active transitions. Reset restores its initial camera and target. Scene units are reported as such. Solvers and transmitted snapshots are unaffected by these commands. Unsupported or detached cameras have no active buttons.
* The 2D magnifier transforms a live host in CSS pixels. It does not increase the simulation resolution. Magnification is limited to 4× and the viewport is constrained to the original bounds. Picking is disabled while magnified. Fit and resize restore the original transform and input. The coordinate utility converts local CSS pixel positions both ways. It does not reinterpret a model's units.
* `views.mjs` uses taps and keyboard events in the lab dialog. It checks a pendulum, a gyroscope and both solar variants. It accepts simulation IDs as optional positional filters.

## Render assets

Generated room reflections replace environment presets in four scenes. Labels use local system-font canvas textures. Reflections, glyphs, spacing and antialiasing can differ across renderers and OS fonts. The Earth Orbit and Moon Lander models use local Draco assets from the installed Three.js distribution. See `public/rendering-licenses.txt`.

`assets.mjs` runs eight scenes. It counts successful draw calls on connected WebGL2 canvases, checks for blocked rendering hosts, local HTTP errors and page errors, and verifies actual nonempty decoded geometry from a worker in both Draco scenes. It measures a plate tectonics viewport after resizing. This test does not check every pixel or scientific model.

## Rerun

Use the installed Node dependencies, Chromium for Playwright, a private lab build and a loopback preview. Set `ESBIKO_TEST_BASE_URL` for a different loopback port. HTTP requests outside the preview and web sockets are blocked. From the project root run the following in a second terminal.

```sh
node scripts/solar-readiness/check.mjs
SOLAR_REPORT=cold.json node scripts/solar-readiness/browser.mjs
VIEW_REPORT=views.json node scripts/solar-readiness/views.mjs
ASSET_REPORT=assets.json node scripts/solar-readiness/assets.mjs
```

The browser checks exit with failure on an unsuccessful case. To reproduce the historical diagnosis, start the original local build separately and use `browser.mjs --baseline`. In normal mode `pass` requires success across all assertions. To increase the number of cold contexts use `SOLAR_ROUNDS` from 1 to 10.
