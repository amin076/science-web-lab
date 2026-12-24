import { PHYSICS } from "./constants";

export class KeplerEngine {
  constructor() {
    this.t = 0;
    this.remainder = 0;
    this.state = { x: 0, y: 0, vx: 0, vy: 0 };
    this.trail = [];
    this.orbitCurve = [];
    this.sweeps = [];
    this.sweepTimer = 0;
    this.sweepPoints = [];
    this.status = "READY"; // READY, STABLE, ESCAPE, CRASHED

    this.orbitParams = { period: 0, energy: 0 };
  }

  reset(r, vMag, angleDeg) {
    this.t = 0;
    this.remainder = 0;
    this.trail = [];
    this.orbitCurve = [];
    this.sweeps = [];
    this.sweepTimer = 0;
    this.sweepPoints = [];
    this.status = "STABLE"; // Assume stable initially

    // Convert Angle (deg) to Rads
    const angleRad = (angleDeg * Math.PI) / 180;

    // Velocity vectors
    const vx = vMag * Math.cos(angleRad);
    const vy = vMag * Math.sin(angleRad);

    this.state = { x: r, y: 0, vx, vy };

    // Calculate Specific Orbital Energy (Vis-viva)
    // E = v^2/2 - GM/r
    // If E < 0: Ellipse (Bound)
    // If E >= 0: Hyperbola/Parabola (Escape)
    const v2 = vMag * vMag;
    const GM = PHYSICS.G * PHYSICS.STAR_MASS;
    const specificEnergy = v2 / 2 - GM / r;

    this.orbitParams = { energy: specificEnergy, a: null, period: 0 };
    // Draw the full analytic conic independently of the limited history trail.
    // The central body's location (0,0) is a focus of this ellipse.
    const h = r * vy;
    const eccentricityX = vy * h / GM - 1;
    const eccentricityY = -vx * h / GM;
    const eccentricity = Math.hypot(eccentricityX, eccentricityY);
    const semiLatusRectum = h * h / GM;
    if (specificEnergy < 0 && semiLatusRectum > 1e-6 && eccentricity < 1) {
      const omega = Math.atan2(eccentricityY, eccentricityX);
      this.orbitCurve = Array.from({ length: 361 }, (_, i) => {
        const trueAnomaly = i * Math.PI / 180;
        const radius = semiLatusRectum / (1 + eccentricity * Math.cos(trueAnomaly));
        return {
          x: radius * Math.cos(trueAnomaly + omega),
          y: radius * Math.sin(trueAnomaly + omega),
        };
      });
    }

    if (specificEnergy >= 0) {
      this.status = "ESCAPE";
    } else {
      // Semi-major axis for ellipse
      const a = -GM / (2 * specificEnergy);
      this.orbitParams.a = a;
      this.orbitParams.period =
        2 * Math.PI * Math.sqrt(Math.pow(Math.abs(a), 3) / GM);
    }
  }

  // Build sectors from the actual path. If a step crosses a time boundary,
  // both sectors share the interpolated position and keep their share of dt.
  recordSweep(x, y, nextX, nextY, dt) {
    // Bound the history for orbits arbitrarily close to escape. At the
    // default 60 Hz this retains at most 241 segments per completed sector.
    const interval = Math.min(4, Math.max(0.2, this.orbitParams.period / 16));
    if (!this.sweepPoints.length) this.sweepPoints.push({ x, y });

    let used = 0;
    while (used < dt) {
      const remaining = dt - used;
      const toBoundary = interval - this.sweepTimer;
      const completes = remaining >= toBoundary - 1e-12;
      used = remaining > toBoundary + 1e-12 ? used + toBoundary : dt;
      const tip = used === dt ? { x: nextX, y: nextY } : {
        x: x + (nextX - x) * (used / dt),
        y: y + (nextY - y) * (used / dt),
      };
      this.sweepPoints.push(tip);
      if (!completes) {
        this.sweepTimer += remaining;
        break;
      }
      const points = this.sweepPoints;
      let twiceArea = 0;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        twiceArea += a.x * b.y - a.y * b.x;
      }
      this.sweeps.push({
        p1: points[0], p2: tip, points, duration: interval, area: Math.abs(twiceArea) / 2,
      });
      if (this.sweeps.length > 12) this.sweeps.shift();
      this.sweepPoints = [tip];
      this.sweepTimer = 0;
    }
  }

  // The integrator uses fixed model steps, not one step per display frame.
  // Drop background backlog beyond 250 ms. Sample HUD/logs in model time.
  advanceFrame(seconds, params) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError("Invalid frame time");
    const dt = PHYSICS.DT;
    this.remainder += Math.min(seconds, 0.25);
    const steps = Math.floor(this.remainder / dt + 1e-10);
    this.remainder = Math.max(0, this.remainder - steps * dt);
    const samples = [];
    for (let i = 0; i < steps; i++) {
      const stats = this.update(dt, params);
      if (stats.crashed || Math.round(this.t / dt) % 6 === 0) {
        samples.push({ ...stats, t: this.t });
      }
      if (stats.crashed) {
        this.remainder = 0;
        break;
      }
    }
    return samples;
  }

  update(dt, params) {
    if (this.status === "CRASHED") return { ...this.getStats(), crashed: true };
    if (!Number.isFinite(dt) || dt < 0 || dt > 1) throw new RangeError("Invalid Kepler time step");
    if (dt === 0) return this.getStats();

    const { x, y, vx, vy } = this.state;
    const r2 = x * x + y * y;
    const r = Math.sqrt(r2);

    // Crash detection (Star radius ~20px visual, Physics radius limit 15)
    if (r < 15) {
      this.status = "CRASHED";
      return { ...this.getStats(), crashed: true };
    }

    // Force Calculation
    const F_mag = (PHYSICS.G * PHYSICS.STAR_MASS) / r2;
    const ax = -F_mag * (x / r);
    const ay = -F_mag * (y / r);

    // Integration
    const newVx = vx + ax * dt;
    const newVy = vy + ay * dt;
    const newX = x + newVx * dt;
    const newY = y + newVy * dt;

    this.state = { x: newX, y: newY, vx: newVx, vy: newVy };
    this.t += dt;

    // Update Trail
    if (this.t % 0.1 < dt) {
      this.trail.push({ x: newX, y: newY });
      if (this.trail.length > PHYSICS.MAX_TRAIL) this.trail.shift();
    }

    if (params.showSweeps && this.status === "STABLE") {
      this.recordSweep(x, y, newX, newY, dt);
    } else if (this.sweeps.length || this.sweepPoints.length) {
      this.sweeps = [];
      this.sweepPoints = [];
      this.sweepTimer = 0;
    }

    return this.getStats();
  }

  getStats() {
    const { x, y, vx, vy } = this.state;
    const lastSweep = this.sweeps.at(-1);
    return {
      r: Math.sqrt(x * x + y * y),
      v: Math.sqrt(vx * vx + vy * vy),
      sweepArea: lastSweep?.area ?? null,
      sweepDuration: lastSweep?.duration ?? null,
      status: this.status,
      crashed: this.status === "CRASHED",
    };
  }
}
