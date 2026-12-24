// Steady fast-spin approximation. The rotor is balanced at the pivot.
// A point mass lies on the positive shaft axis, a distance rodLength away.
// Tilt is elevation from the horizontal, azimuth is about world +Y.
export const WEIGHT_KG = 0.2;

export function sampleGyroscope(p, t = 0, spin = 0, prec = 0) {
  const { mass, diskRadius, spinSpeed: omega, tilt, rodLength = 0.4 } = p;
  const I = 0.5 * mass * diskRadius ** 2;
  const L = I * omega;
  const currentTilt = tilt * Math.PI / 180;
  const moment = WEIGHT_KG * 9.81 * rodLength;
  const tau = moment * Math.cos(currentTilt);
  // |dL/dt| = Ω L cos(tilt). Cancel the common projection in tau.
  // A vertical axis has no observable azimuth. Zero spin is singular.
  const estimate = L > 0 && Math.abs(Math.cos(currentTilt)) > 1e-12
    ? moment / L : null;
  // Display guard, not a universal accuracy guarantee. Suppress the
  // fast-spin estimate entirely when precession would outrun spin.
  const Omega = estimate !== null && estimate < omega ? estimate : null;
  const validity = Omega === null ? "unavailable"
    : Omega > 0.1 * omega ? "slow" : "fast";
  return {
    t, spin, prec, tilt, currentTilt, omega, I, L, tau, Omega, validity,
    r_weight: rodLength,
    KE: 0.5 * I * omega ** 2,
    PE: moment * Math.sin(currentTilt),
  };
}

export function stepGyroscope(previous, params, seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError("Invalid step duration");
  const atEnd = sampleGyroscope(params, previous.t + seconds,
    previous.spin + params.spinSpeed * seconds, previous.prec);
  if (atEnd.Omega !== null) atEnd.prec += atEnd.Omega * seconds;
  return atEnd;
}
