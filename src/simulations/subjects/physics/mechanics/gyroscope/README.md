# Gyroscope motion

**Registry key** `physics.mechanics.gyroscope`

## Model and limits

The vertical axis is +Y. The shaft starts along +X and tilts upward about +Z.
Its azimuth advances about +Y. A 0.2 kg point load lies 0.4 m from the pivot
on this shaft. A uniform disk is centred on the pivot. All lengths are in
metres, angles in the control panel are in degrees and angular rates in rad/s.

`physics.js` uses steady fast-spin precession at fixed elevation θ. In this
approximation the spin dominates the angular momentum, with I = MR²/2 and
L ≈ Iω. The torque magnitude is mgℓ cos θ. Changing the azimuth at rate Ω
gives |dL/dt| = ΩL cos θ, hence Ω ≈ mgℓ/L for a nonvertical axis.
See [UCSD mechanics, lecture 23, p. 4](https://courses.physics.ucsd.edu/2007/Fall/physics2aa/documents/Lecture23-2A.pdf#page=4).

This does not integrate the full rigid body equations. Nutation, gimbal
and load inertia, bearing losses and corrections to the spin from azimuthal
motion are omitted. Energy readouts refer to disk spin and load elevation
relative to the pivot. The arrows show direction only. Parameter changes
are prescribed externally, so conservation across edits is not expected.

The UI flags Ω/ω > 0.1 and suppresses precession when Ω/ω ≥ 1, spin is zero
or the axis is vertical. These thresholds are illustrative display guards,
not error bounds. An unavailable rate is represented by `null`. The view
freezes azimuth in that case. Pausing preserves the current orientations.
Reset clears the trajectory, chart samples and clock, keeping current inputs.

## Agent-ready / MCP integration

Simulation ID:

```text
physics.mechanics.gyroscope
```

Adapter:

```text
gyroscope-adapter.v1
```

Standard actions:

```text
open
configure
readState
play
pause
reset
```

Agent-configurable parameters:

```text
spinSpeed   0..50 rad/s
tilt        0..85 degrees
mass        0.1..5 kg
showVectors boolean
showTrail   boolean
```

Embedded mode uses the shared query convention:

```text
?embed=mcp-app&mcp.spinSpeed=18&mcp.tilt=35&mcp.mass=1.5
```

The component uses `readEmbeddedMcpParameters(...)`; it does not implement custom MCP query parsing.

## Semantic controls

Primary controls expose stable agent/accessibility identities:

```text
data-agent-action="play"
data-agent-action="pause"
data-agent-action="reset"

data-agent-param="spinSpeed"
data-agent-param="tilt"
data-agent-param="mass"
data-agent-param="showVectors"
data-agent-param="showTrail"
```

Do not replace these with DOM-position-based automation.

## Responsive / iframe behavior

The simulation is designed to run both as a normal Esbiko page and inside the shared MCP App iframe.

Responsive changes include:

- narrow physics overlay on compact screens
- detailed force overlay hidden at very narrow widths
- touch-sized play/reset controls
- toggle controls stack on compact widths
- charts use compact padding/heights
- embedded control panel uses a narrower preferred width
- stage maintains a minimum usable height

Automated browser checks cover:

```text
360 x 500
600 x 600
900 x 650
1280 x 720
```

The browser test asserts:

- no horizontal page overflow
- non-zero 3D stage dimensions
- visible/reachable play and reset controls
- >=44px primary control targets
- no uncaught page errors

See:

```text
scripts/test-gyroscope-responsive.mjs
.github/workflows/gyroscope-agent-ready.yml
```
