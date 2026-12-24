// SI units, positive displacement downwards from static equilibrium.
// Both the native canvas and private sessions use this exact propagator.
export const springDefaults = Object.freeze({
  k: 20, mass: 1, displacement: 2, velocity: 0, damping: 0.1,
  showTrails: true, showVectors: true, showInfo: true,
});

// exp(A t) = C I + S (A + a I) for m x'' + b x' + k x = 0, a = b/(2m).
// In the overdamped case use decaying roots instead of multiplying exp by cosh.
export function springAt({ mass, k, displacement: x, velocity: v, damping }, seconds) {
  const a = damping / (2 * mass), w2 = k / mass, discriminant = w2 - a * a;
  let C, S;
  if (discriminant > 0) {
    const w = Math.sqrt(discriminant), decay = Math.exp(-a * seconds);
    C = decay * Math.cos(w * seconds);
    S = decay * Math.sin(w * seconds) / w;
  } else if (discriminant < 0) {
    const q = Math.sqrt(-discriminant);
    const slow = Math.exp(-w2 * seconds / (a + q));
    const diff = -Math.expm1(-2 * q * seconds);
    C = slow * (1 - diff / 2);
    S = slow * diff / (2 * q);
  } else {
    C = Math.exp(-a * seconds);
    S = seconds * C;
  }
  return {
    displacement: C * x + S * (v + a * x),
    velocity: C * v - S * (w2 * x + a * v),
  };
}
