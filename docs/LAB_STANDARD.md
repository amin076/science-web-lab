# Esbiko lab standard v1 | Local acceptance guide

The web simulations share RunSimulation, keyed by canonical ID. The standalone HTML projectile is independent of React. Model contracts and the lab envelope have separate acceptance criteria. The build does not grant scientific approval or publish results.

## Creation and integration

1. Run `npm run lab:new -- math.geometry.my-shape 2 static` in a clean local copy. This creates a draft under artifacts/drafts. The incomplete draft must fail validation. Follow ADDING_A_SIMULATION.md to register the implementation with a permanent ID and unique last segment.
2. Complete src/platform/lab/activities.json. Identify the audience, source, limits, prediction and transfer task. Provide one independent exercise with explicit assumptions, units, finite domain, step and initial value. Bind the calculation in checks.js and a separately derived numeric fixture in scripts/lab-standard/test.mjs. Leave prefix blank without a suitable read-only tool.
3. Add a science-contracts/profiles document and bind the actual computation in scripts/science-contracts/models.mjs. See pendulum for time, Coulomb for a 3D field and polygons for discrete geometry. The legacy file lists 37 existing IDs. Remove the relevant entry when qualifying each model. Review any expansion of the exception list explicitly. A new model needs a binding.
4. Run `npm run platform:catalog`, `npm run test:labs` and `npm run build`. Review generated differences, then run `npm run lab:verify`. Include raw browser checks with any merge request. Never merge on a successful build alone.

## Acceptance matrix

|Scope and origin|Requirement and purpose|Acceptance evidence|Exceptions and review|
|---|---|---|---|
|Existing manifests plus new reconciliation|Give every lab a stable ID, loader, subject, route, audience, source and limits.|prepare.mjs checks actual web registry, catalog, REST list, MCP profiles, adapters and standalone reference. Drift must fail.|The independent HTML reference is outside REST. Gearbox is held outside MCP. No sitemap changes.|
|New version stamp|Link one notebook to the client and server-side catalog.|SHA-256 covers normalized source text in the listed directories and root lock. Check both generated files after build.|This is not a deployment signature or asset digest. Test response headers on an authorized staging host separately.|
|Existing model protocols with new executable profiles|Declare units, conversions, signs, bounds, defaults, frame, solver, limits, clock and numerical tolerance.|Schema, semantic checks, numeric fixtures, defaults and negative mutations must pass. Test boundaries, invariant and an independent calculation.|Missing legacy fields remain unknown. A source URL does not prove accuracy.|
|Existing time and control|Separate simulated seconds, display frames and wall time.|Pause, step by the stated interval, configure, reset and restore. Compare manual and agent readback. A successful transport response is insufficient.|Static and discrete views require no artificial time. Camera sessions do not imply model control. Replay needs separate model tests.|
|New learning tools|Predict, vary one quantity, compare, explain, transfer. Give each axis a variable and unit, table and text equivalent.|Check slider endpoints, value, plot, table, saved row, CSV and JSON. Live snapshots retain native keys and clock where available. Row time is UTC wall time.|Independent checks do not change the live model. Imported live data and notes are unverified. Import restores the notebook only. Export before leaving the page.|
|2D renderer and new view layer|Record physical origin, axes, aspect, vector scale, touch mapping and inverse transform.|Pixel round trips, bounds, fit and real controls. Test world-to-pixel, drag, plot correspondence, DPR and time after rotation on each native lab.|Inspection zoom is a display transform. Picking is disabled while magnified. Fit restores normal interaction. CSS checks cannot prove world coordinates.|
|3D controls and new recovery|Define world units, educational scale, target, FOV, clipping, occlusion and tracking.|Verify camera readback, zoom, reset, stale commands, cleanup, WebGL loss, retry and non-WebGL exercise. Compare paused physics and inspect transitions and repeated mounts.|The independent exercise preserves one task. Retrying starts a new scene. The notebook survives. A camera adapter is distinct from a model session.|
|New shared recorder and privacy switch|No microphone or upload from the shared recorder. Stop on size mismatch or view loss.|Decode actual downloads. Check non-empty frames, duration and dimensions. Test permission denial and teardown separately in audio labs.|Single eligible canvas, silent, up to 30 s. DOM, SVG, overlays, captions and mixed audio require separate capture.|
|Accessibility and stability|No document or guide overflow. Return focus and offer text, keyboard and no-audio alternatives.|Desktop, resized phone, direct touch, keyboard, focus, reduced-motion CSS, RTL and LTR checks. Inspect contrast, reading order, large text, motion sensitivity, captions and drag alternatives on hardware.|Emulated viewports cannot certify WCAG. Identify the scope, owner, reason and retest date for every waiver.|
|Asset licensing|Check provenance of original and new assets.|Review rendering-licenses.txt, scientific references, data terms and attribution before publication.|Manual review. Unresolved terms block public use of the affected material.|

## Browser checks

Use Node 22, root and functions dependencies, Playwright Chromium and demo values from the private kit. Run the kit's preview.py with --root pointing to dist. Use loopback exclusively. The private flag suppresses automatic analytics, view tracking and registration of service workers. It is not a firewall. Do not log in. Keep separate first runs and retries.

```sh
export ESBIKO_TEST_BASE_URL=http://127.0.0.1:4173
export LAB_OUTPUT="$PWD/artifacts/standard-browser"
node scripts/standard-browser/run.mjs --standalone --compact
node scripts/standard-browser/mobile.mjs --standalone
python3 scripts/standard-browser/summarize.py "$LAB_OUTPUT"
node scripts/standard-browser/frames.mjs
npm run test:lab:browser
node scripts/science-contracts/private-browser.mjs --build
node scripts/science-contracts/capture-browser.mjs
node scripts/solar-readiness/browser.mjs
node scripts/solar-readiness/views.mjs
node scripts/solar-readiness/assets.mjs
npm run test:science:browser
node scripts/science-contracts/performance.mjs
```

## Device budget and version changes

Initial pilot targets are median usable controls within 3 s and median click-to-next-frame within 100 ms. Aim for a 30 fps lesson with median frame time at most 33.4 ms and p95 at most 50 ms. Investigate paired recording slowdown above 20%, stalled input or sustained memory growth after ten mount/dispose cycles. These are proposed targets for classroom interaction, not measurements of actual hardware. Test a phone, tablet, school PC, classroom display and workstation. Separate cold and repeat loads, cache hits, GPU/resource counts and navigation stability.

A scientific change requires a new model version and renewed reference and invariant tests. Breaking storage changes need a new format, an explicit converter, round-trip fixture and recovery path. The present reader rejects different builds. Keep old JSON and use CSV to compare across builds. Freeze input and patch hashes for rollback.
