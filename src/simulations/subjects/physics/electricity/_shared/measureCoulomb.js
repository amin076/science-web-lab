// q1 and q2 are in microcoulombs, distanceM is in metres. The input k
// is the numerical coefficient of 10^9 N m²/C². Existing clients read
// magnitude in millinewtons for display. Scientific consumers use newtons.
export function measureCoulomb(q1, q2, distanceM, k = 8.99, minR = 1e-4) {
  if (![q1, q2, distanceM, k, minR].every(Number.isFinite) ||
      k <= 0 || minR <= 0 || distanceM < 0) {
    throw new RangeError("Invalid electrostatic input");
  }
  if (distanceM < minR) {
    return { magnitude: null, newtons: null, direction: "undefined", valid: false };
  }
  const product = (q1 * 1e-6) * (q2 * 1e-6);
  const newtons = k * 1e9 * Math.abs(product) / (distanceM * distanceM);
  if (!Number.isFinite(newtons)) throw new RangeError("Nonfinite Coulomb force");
  return {
    newtons,
    magnitude: newtons * 1000,
    valid: true,
    direction: product === 0 ? "neutral" : product > 0 ? "repulsive" : "attractive",
  };
}

// Export exactly the displayed sample. Empty numeric cells mean undefined.
// Only computed numeric fields and fixed model labels are serialized.
export function coulombSnapshotCsv({ q1, q2, pos1, pos2, k, distance, force }) {
  const header = "q1_uC,q2_uC,x1_m,y1_m,z1_m,x2_m,y2_m,z2_m,k_N_m2_C2,distance_m,force_N,direction,valid";
  const row = [q1,q2,pos1.x,pos1.y,pos1.z,pos2.x,pos2.y,pos2.z,k*1e9,distance,
    force.valid ? force.newtons : "",force.direction,force.valid];
  return [header,row.join(","),""].join("\r\n");
}
