# Simulation Spec — Block and Tackle

**Registry Key:** physics.mechanics.pulley-system
**Folder:** src/simulations/subjects/physics/mechanics/pulley-system
**Subtitle:** Rope and Pulley system

---

## 1) Goal

Create a 2D interactive simulation of pulley systems (Fixed, Movable, and Block & Tackle). Users should be able to adjust load mass, effort force, and configuration to understand Mechanical Advantage (MA). The simulation visualizes tension, weight, and the resulting acceleration of the load.

---

## 2) Units & Timing

- **Length:** meters (m)
- **Time:** seconds (s)
- **Mass:** kilograms (kg)
- **Force:** Newtons (N)
- **pxPerMeter:** 50 (Visual scale)
- **MAX_DT:** 1/60s (Physics clamp)

---

## 3) Inputs (UI Controls)

| key         | label         | type   | unit | default | min |  max | step | notes                                                         |
| ----------- | ------------- | ------ | ---- | ------: | --: | ---: | ---: | ------------------------------------------------------------- |
| config      | Configuration | select | -    |     bt2 |   - |    - |    - | Options: Fixed (MA=1), Movable (MA=2), Luff (3), Double (4), Gyn (5), Triple (6) |
| loadMass    | Load Mass     | number | kg   |      50 |   1 |  500 |    1 | Mass of the block                                             |
| effortForce | Effort Force  | number | N    |     150 |   0 | 2000 |    5 | Input force (pulling the rope)                                |
| g           | Gravity       | number | m/s² |    9.81 |   0 |   20 | 0.01 |                                                               |
| efficiency  | Efficiency    | number | -    |     1.0 | 0.5 |  1.0 | 0.01 | Simulates friction loss                                       |
| damping     | Damping       | number | Ns/m |      10 |   0 |  200 |    1 | Air resistance/friction                                       |
| showForces  | Show forces   | toggle | -    |    true |   - |    - |    - | Show/hide vector arrows                                       |

Buttons:

- Start/Stop: Toggles physics loop.
- Reset: Resets t=0, v=0, y=default.

---

## 4) Outputs (HUD)

| key  | label                | unit | formula / definition                                                      |
| ---- | -------------------- | ---- | ------------------------------------------------------------------------- |
| t    | Time                 | s    | Simulation clock                                                          |
| MA   | Mechanical Advantage | -    | Theoretical multiplier (1–6)                                       |
| T    | Tension              | N    | Equal to Effort Force (if rope is massless)                               |
| W    | Weight               | N    | `mass * g`                                                                |
| F_up | Lift Force           | N    | `MA * T * efficiency`                                                     |
| reactionDown | Stop force | N | Signed reaction from the table or upper stop, positive downward |
| netDown | Net force | N | `W - F_up - damping*v + reactionDown` |
| a    | Acceleration         | m/s² | `(W - F_up - damping*v) / m in free travel`                                              |
| y    | Position             | m    | Distance from top beam, positive down in the model and view |

---

## 5) Charts

Series keys: `y` (pos), `v` (vel), `a` (acc), `W` (weight), `F_up` (lift).

Sampling policy:

- sampleRate: 30 Hz
- windowSec: 10 s
- maxPoints: 300

---

## 6) Physics / Logic

The efficiency slider is a constant force multiplier for this classroom model.
It does not resolve direction-dependent friction, pulley inertia, rope slack or
power dissipation during backdriving. The arrows indicate selected forces.
Their lengths are clipped for legibility. A down arrow beside the tension label
indicates the end of the strand lies below the viewport.

1. **Kinematics:** Analytic free travel with constant effort and linear viscous drag during each step. Direction is the sign of velocity, including when the load decelerates.
2. **Dynamics:**
   - Downward Force: `W = m*g`
   - Upward Force: `Lift = T * MA * efficiency`
   - Net Force: `W - Lift - (damping * v) + reactionDown`
   - Acceleration: `F_net / m`
3. **Constraints:**
   - Floor constraint at `yMax`.
   - Ceiling constraint at `yMin` (block hits pulleys).
   - End-of-step contact clamp. A stop cancels outward acceleration at rest.
   - The illustrated rope is schematic. The free end travels MA times the vertical displacement of the load in the opposite direction.

---

## 7) Acceptance Checks (Manual)

### Test Case 1: Equilibrium

Inputs: Fixed Pulley (MA=1), Mass=10kg, g=10.
Expected: To hold the mass stationary, Effort Force must be ~100N.

- If Effort = 110N, mass accelerates up.
- If effort drops to 90 N in mid-air, the acceleration is downward. The load continues to rise until its velocity crosses zero. At rest on the table the missing 10 N comes from the support.

### Test Case 2: Mechanical Advantage

Inputs: Movable Pulley (MA=2), Mass=10kg, g=10 (Weight=100N).
Expected: Effort needed to hold is ~50N (100N / 2).

### Test Case 3: Block & Tackle

Inputs: BT2 (MA=4), Mass=100kg, g=10 (Weight=1000N), efficiency=1.
Expected: Effort to lift should be > 250N. With 255 N, the initial acceleration is −0.2 m/s² (upward).
