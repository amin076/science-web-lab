// Thin uniform beam, point loads on its centreline, positive angle CCW.
// The visible half-thickness is used for contact and drawing only.
export const GRAVITY = 9.8;

export function weightPosition(x, beam) {
  return Math.min(beam.rightArmLength, Math.max(-beam.leftArmLength, x));
}

export function plankCenter(beam) {
  return (beam.rightArmLength - beam.leftArmLength) / 2;
}

// The first lower corner touches at arm sin(angle) + half cos(angle) = height.
// If the ground is out of reach the pivot stops at 90 degrees.
function stopAngle(arm, beam) {
  const half = beam.plankThickness / 2;
  const radius = Math.hypot(arm, half);
  if (beam.fulcrumHeight > radius) return Math.PI / 2;
  return Math.max(0, Math.asin(beam.fulcrumHeight / radius) - Math.atan2(half, arm));
}

export function constrainBeam(beam, restitution = 0) {
  const max = stopAngle(beam.leftArmLength, beam);
  const min = -stopAngle(beam.rightArmLength, beam);
  const angle = Math.max(min, Math.min(max, beam.angle));
  const omega = beam.angularVelocity;
  const hit = (angle === max && omega > 0) || (angle === min && omega < 0);
  return { ...beam, angle, angularVelocity: hit ? -restitution * omega : omega };
}

export function measureSeesaw(beam, weights, damping, friction) {
  const length = beam.leftArmLength + beam.rightArmLength;
  const center = plankCenter(beam);
  const gCos = GRAVITY * Math.cos(beam.angle);
  const plankTorque = -beam.plankMass * center * gCos;
  let totalInertia = beam.plankMass * (length ** 2 / 12 + center ** 2);
  let leftTorque = Math.max(0, plankTorque);
  let rightTorque = Math.max(0, -plankTorque);

  for (const w of weights) {
    if (!w.placed) continue;
    const r = weightPosition(w.position, beam);
    const torque = -w.mass * r * gCos;
    totalInertia += w.mass * r ** 2;
    if (r < 0) leftTorque += torque;
    else rightTorque -= torque;
  }

  // Preserve the original sliders' ranges: 0–10 N m s/rad and 0–50 N m.
  const applied = leftTorque - rightTorque - 10 * damping * beam.angularVelocity;
  const frictionLimit = 50 * friction;
  const opposing = beam.angularVelocity === 0
    ? Math.sign(applied) * Math.min(Math.abs(applied), frictionLimit)
    : Math.sign(beam.angularVelocity) * frictionLimit;
  let netTorque = applied - opposing;
  // At a hard stop the support reacts against any further outward torque.
  if (beam.angularVelocity === 0 && (
    (beam.angle >= stopAngle(beam.leftArmLength, beam) && netTorque > 0) ||
    (beam.angle <= -stopAngle(beam.rightArmLength, beam) && netTorque < 0)
  )) netTorque = 0;

  return { netTorque, totalInertia, leftTorque, rightTorque, plankTorque };
}

export function stepSeesaw(beam, weights, damping, friction, seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError("Invalid step duration");
  if (!seconds) return beam;
  const count = Math.ceil(seconds * 240);
  const dt = seconds / count;
  let next = beam;
  for (let i = 0; i < count; i++) {
    const { netTorque, totalInertia } = measureSeesaw(next, weights, damping, friction);
    const deltaOmega = netTorque / totalInertia * dt;
    let omega = next.angularVelocity + deltaOmega;
    // End a slip at rest. Reconsider breakaway under the current loads next step.
    let slipTime = dt;
    if (friction > 0 && next.angularVelocity * omega < 0) {
      slipTime = dt * (-next.angularVelocity / deltaOmega);
      omega = 0;
    }
    // Use mean angular speed during each constant-acceleration substep.
    next = constrainBeam({
      ...next,
      angle: next.angle + 0.5 * (next.angularVelocity + omega) * slipTime,
      angularVelocity: omega,
    }, 0.2);
    // A rebound that cannot leave the stop within one substep settles.
    // Avoid a persistent nonzero velocity from repeated substep impacts.
    if (omega * next.angularVelocity < 0 &&
        next.angularVelocity * deltaOmega < 0 &&
        Math.abs(next.angularVelocity) <= Math.abs(deltaOmega)) {
      next.angularVelocity = 0;
    }
  }
  const atEnd = measureSeesaw(next, weights, damping, friction);
  return { ...next, angularAcceleration: atEnd.netTorque / atEnd.totalInertia };
}

// Canvas y increases downwards. Positions and the inverse drag projection
// share the same rotation used to draw the plank.
export function canvasPoint(position, beam, pivot, scale, above = 0) {
  const c = Math.cos(beam.angle), s = Math.sin(beam.angle);
  return {
    x: pivot.x + scale * (position * c - above * s),
    y: pivot.y - scale * (position * s + above * c),
  };
}

export function dragPosition(point, beam, pivot, scale) {
  const dx = point.x - pivot.x, dy = point.y - pivot.y;
  return weightPosition((dx * Math.cos(beam.angle) - dy * Math.sin(beam.angle)) / scale, beam);
}

// Invert CSS object-fit: contain, including centred letterboxing.
export function pointerInCanvas(event, rect, width, height) {
  const scale = Math.min(rect.width / width, rect.height / height);
  return {
    x: (event.clientX - rect.left - rect.width / 2) / scale + width / 2,
    y: (event.clientY - rect.top - rect.height / 2) / scale + height / 2,
  };
}
