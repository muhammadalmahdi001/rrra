// Agent 4: ramps and smashable cones, placed on the straights of any track.
const STRAIGHT = 0.005; // curvature limit, 1/m

/** True when the road stays straight from s - before to s + after. */
function straight(geom, s, before, after) {
  for (let d = -before; d <= after; d += 4) {
    if (Math.abs(geom.curvatureSmooth[geom.indexAtS(s + d)]) > STRAIGHT || geom.tunnelAt(s + d)) return false;
  }
  return true;
}

export function buildExtras(geom) {
  const L = geom.length, ramps = [], smashables = [];
  const side = geom.width / 2 - 3;
  let last = -Infinity;
  // Keep clear of the grid; leave room to line up before a ramp and to land after it.
  for (let s = 180; s < L - 140 && ramps.length < 3; s += 6) {
    if (s - last < 280 || !straight(geom, s, 25, 80)) continue;
    ramps.push({ start: s / L, end: (s + 10) / L, height: 0.9, lat: ramps.length % 2 ? -side : side, width: 4.2 });
    last = s;
  }
  const edge = geom.width / 2 - 1.4;
  for (let c = 0; c < 6; c++) {
    const s = (L * (c + 0.6)) / 6.4;
    const lat = (c % 2 ? -1 : 1) * edge;
    for (let k = 0; k < 4; k++) smashables.push({ id: `cone-${c}-${k}`, at: (s + k * 6) / L, lat });
  }
  return { ramps, smashables };
}
