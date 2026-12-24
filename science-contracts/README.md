# Scientific profiles and local capture

Run from the project root after installing the locked development dependencies and regenerating the platform catalog. The validator uses the locked Ajv 6 implementation and JSON Schema draft 7. It runs offline and never executes code named by profile data.

~~~sh
node scripts/science-contracts/check.mjs --test --json
node scripts/science-contracts/check.mjs --require physics.mechanics.simple-pendulum
node scripts/science-contracts/check.mjs --catalog functions/api/data/platformCatalog.generated.json
~~~

The three profiles bind to real source models. Each case starts with its profile defaults. Each declared output is compared with a separate numerical calculation and each fixture expectation is checked against both results. The pendulum is undamped and runs at 240 steps per second. Polygon time is presentation-only. Coulomb fixtures use the stricter 0.01 m separation domain. Force in newtons comes from the shared kernel. The adapter reconstructs Cartesian components for the second charge from the scalar result and direction.

The legacy list freezes 37 inherited IDs for warnings only. Any new ID needs a reviewed profile and binding in scripts/science-contracts/models.mjs. Retire a legacy exemption when migrating a model. Repeat --require to treat missing profiles as failures for specific IDs. A valid proposal alone supplies no evidence of actual keyboard support, remote controls, pedagogy, or production readiness.

## Capture

The capture panel selects a visible canvas by recent pointer interaction or visible area. Users can choose another visible canvas. It records the entire selected canvas buffer, excluding HTML overlays, microphone and other sound. A view with no visible canvas offers no capture. Browsers may refuse protected media. Start motion before recording as an idle renderer may supply no frames. Stop before resizing or navigating. A hidden tab or resized source can end the recording early. Leaving the simulation discards unsaved media.

Local recordings are capped at 30 seconds and 64 MiB. Playback depends on native WebM or MP4 support. PNG and video exports each offer a separate metadata download with the simulation ID, wall-clock timing, dimensions and file information. These are visual observations. Use an independent scientific state export for numerical replay.

With a local preview listening on port 4173 and a compatible Playwright Chromium installed, run the following command. The browser probe downloads the image, clip and metadata, examines the image, checks real video decoding, and inspects stream shutdown. Results are written under artifacts/science-capture unless CAPTURE_OUT is set.

~~~sh
node scripts/science-contracts/capture-browser.mjs
~~~

## Private telemetry check

For an isolated build set VITE_ESBIKO_PRIVATE_LAB=1 before starting Vite or building. A fresh document opened with ?labPrivate=1 also opts in. The opt-in remains active through in-app navigation in that document. Opening another URL in a new document requires the flag again. Entering the mode after a normal page has loaded cannot retract events already sent or unload third-party scripts. Start with a fresh signed-out browser context.

This setting skips Google Analytics, Clarity, experiment view counts and popularity reads. It does not disable authentication, explicit user actions, external assets or session APIs, and is not a network firewall. Use a local-only preview and a separate network policy for isolation. The browser probe blocks outbound requests and fails on any attempt during the two tested loads.

~~~sh
node scripts/science-contracts/private-test.mjs
node scripts/science-contracts/private-browser.mjs
# Only on a build made with VITE_ESBIKO_PRIVATE_LAB=1
node scripts/science-contracts/private-browser.mjs --build
~~~
