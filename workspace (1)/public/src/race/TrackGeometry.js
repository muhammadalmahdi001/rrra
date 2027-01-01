// APEX VELOCITY — Track spline sampling, projection and localisation.
import * as THREE from 'three';

const BLEND_M = 24; // metres over which banking eases in and out
const smooth = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

export class TrackGeometry {
  constructor(trackDef) {
    this.def = trackDef;
    this.width = trackDef.width;
    const pts = trackDef.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    this.length = this.curve.getLength();
    this.count = Math.max(600, Math.min(2200, Math.round(this.length / 1.45)));
    this.spacing = this.length / this.count;
    const spaced = this.curve.getSpacedPoints(this.count - 1); // count points, last != first
    // getSpacedPoints(n) returns n+1 points including both endpoints; use first `count`.
    const raw = this.curve.getSpacedPoints(this.count);
    const N = this.count;
    this.px = new Float32Array(N); this.py = new Float32Array(N); this.pz = new Float32Array(N);
    this.tx = new Float32Array(N); this.ty = new Float32Array(N); this.tz = new Float32Array(N);
    this.rx = new Float32Array(N); this.rz = new Float32Array(N);
    this.yaw = new Float32Array(N);
    this.curvature = new Float32Array(N);
    this.curvatureSmooth = new Float32Array(N);
    this.distanceS = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const p = raw[i];
      this.px[i] = p.x; this.py[i] = p.y; this.pz[i] = p.z;
      this.distanceS[i] = i * this.spacing;
    }
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      let dx = raw[b].x - raw[a].x, dy = raw[b].y - raw[a].y, dz = raw[b].z - raw[a].z;
      const hl = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / hl; this.ty[i] = dy / hl; this.tz[i] = dz / hl;
      // right = up x tangent (horizontal): up=(0,1,0), t=(tx,ty,tz) => (tz, 0, -tx)
      this.rx[i] = dz / hl; this.rz[i] = -dx / hl;
      this.yaw[i] = Math.atan2(dx, dz);
    }
    // signed curvature (positive = turning right)
    for (let i = 0; i < N; i++) {
      const a = (i - 2 + N) % N, b = (i + 2) % N;
      let d = this.yaw[b] - this.yaw[a];
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.curvature[i] = d / (4 * this.spacing);
    }
    // smooth curvature
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let k = -3; k <= 3; k++) s += this.curvature[(i + k + N) % N];
      this.curvatureSmooth[i] = s / 7;
    }
    // bounding box for minimap
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < N; i++) {
      minX = Math.min(minX, this.px[i]); maxX = Math.max(maxX, this.px[i]);
      minZ = Math.min(minZ, this.pz[i]); maxZ = Math.max(maxZ, this.pz[i]);
    }
    this.bounds = { minX, maxX, minZ, maxZ };
  }

  wrapIndex(i) {
    const N = this.count;
    return ((i % N) + N) % N;
  }
  wrapS(s) {
    const L = this.length;
    return ((s % L) + L) % L;
  }
  indexAtS(s) {
    const L = this.length;
    return this.wrapIndex(Math.round((((s % L) + L) % L) / this.spacing));
  }
  pointAtS(s, out = { x: 0, y: 0, z: 0 }) {
    const f = this.wrapS(s) / this.spacing;
    const i0 = Math.floor(f) % this.count;
    const i1 = (i0 + 1) % this.count;
    const t = f - Math.floor(f);
    out.x = this.px[i0] + (this.px[i1] - this.px[i0]) * t;
    out.y = this.py[i0] + (this.py[i1] - this.py[i0]) * t;
    out.z = this.pz[i0] + (this.pz[i1] - this.pz[i0]) * t;
    return out;
  }
  tangentAtS(s) {
    const i = this.indexAtS(s);
    return { x: this.tx[i], y: this.ty[i], z: this.tz[i] };
  }
  rightAtS(s) {
    const i = this.indexAtS(s);
    return { x: this.rx[i], z: this.rz[i] };
  }
  yawAtS(s) {
    return this.yaw[this.indexAtS(s)];
  }
  /** Position on track from arc-length s and lateral offset (+ = right). */
  placeAt(s, lateral = 0, out = {}) {
    const i = this.indexAtS(s);
    out.x = this.px[i] + this.rx[i] * lateral;
    out.y = this.py[i];
    out.z = this.pz[i] + this.rz[i] * lateral;
    out.yaw = this.yaw[i];
    return out;
  }

  /**
   * Project a world (x,z) point onto the track. Returns nearest sample, arc length s,
   * lateral offset (+ right), and index. `hintIdx` makes it O(window) during normal driving.
   */
  project(x, z, hintIdx = -1, window = 36) {
    const N = this.count;
    let best = -1, bestD = Infinity;
    if (hintIdx >= 0) {
      for (let k = -window; k <= window; k++) {
        const i = (hintIdx + k + N) % N;
        const dx = x - this.px[i], dz = z - this.pz[i];
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
      if (bestD > 900) best = -1; // lost (teleport/collision) → full search
    }
    if (best < 0) {
      bestD = Infinity;
      for (let i = 0; i < N; i += 2) {
        const dx = x - this.px[i], dz = z - this.pz[i];
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
      // refine neighbors
      for (let k = -2; k <= 2; k++) {
        const i = (best + k + N) % N;
        const dx = x - this.px[i], dz = z - this.pz[i];
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = i; }
      }
      // now local refine with tangent projection
      hintIdx = best;
    }
    const i = best;
    const dx = x - this.px[i], dz = z - this.pz[i];
    const along = dx * this.tx[i] + dz * this.tz[i];
    const lateral = dx * this.rx[i] + dz * this.rz[i];
    let s = i * this.spacing + along;
    // wrap s
    const L = this.length;
    if (s < 0) s += L; else if (s >= L) s -= L;
    // check neighbors along tangent for forward/backward accuracy
    return { index: i, s, lateral, along, y: this.py[i] };
  }

  // Road surface queries.
  // `i` is a sample index and may be fractional (use s / spacing for smooth values).
  // `lat` is the lateral offset in metres (+ = right).
  // Optional track data:
  //   ramps    [{start, end, height, lat, width}]  wedge rising from start to a lip at end
  //   banks    [{start, end, angle}]               angle in radians, + = left edge raised
  //   surfaces [{start, end, kind}]                surface name override
  // start/end are lap fractions; start > end wraps past the line.

  /** Metres into a range and its total length at sample i, or null if outside. */
  spanAt(i, range) {
    const u = (this.wrapS(i * this.spacing)) / this.length;
    const len = (range.end - range.start + 1) % 1;
    const into = (u - range.start + 1) % 1;
    if (into > len) return null;
    return { into: into * this.length, len: len * this.length };
  }

  /** Ramp under this point, or null. */
  rampAt(i, lat = 0) {
    for (const r of this.def.ramps || []) {
      if (Math.abs(lat - (r.lat || 0)) > (r.width ?? this.width) / 2) continue;
      const span = this.spanAt(i, r);
      if (span) return { ramp: r, t: span.len > 0 ? span.into / span.len : 0 };
    }
    return null;
  }

  /** Road bank angle in radians. Positive raises the left edge (favours right turns). */
  bankAt(i) {
    for (const b of this.def.banks || []) {
      const span = this.spanAt(i, b);
      if (!span) continue;
      const blend = Math.min(BLEND_M, span.len / 2) || 1;
      return b.angle * smooth(span.into / blend) * smooth((span.len - span.into) / blend);
    }
    return 0;
  }

  /** Height above the road centreline from ramps. Banking is reported by bankAt only. */
  heightAt(i, lat = 0) {
    const hit = this.rampAt(i, lat);
    return hit ? hit.ramp.height * hit.t : 0;
  }

  /** World altitude of the drawn surface (slope, banking and ramps), for placing objects. */
  surfaceY(i, lat = 0) {
    const f = this.wrapS(i * this.spacing) / this.spacing;
    const i0 = Math.floor(f) % this.count;
    const i1 = (i0 + 1) % this.count;
    const base = this.py[i0] + (this.py[i1] - this.py[i0]) * (f - Math.floor(f));
    return base - lat * Math.tan(this.bankAt(i)) + this.heightAt(i, lat);
  }

  /** Surface name: 'ramp', a `surfaces` override, or 'asphalt'. */
  surfaceAt(i, lat = 0) {
    if (this.rampAt(i, lat)) return 'ramp';
    for (const z of this.def.surfaces || []) {
      if (this.spanAt(i, z)) return z.kind;
    }
    return 'asphalt';
  }

  /** Iterate all samples for building meshes. */
  forEachSample(fn) {
    for (let i = 0; i < this.count; i++) {
      fn(i, this.px[i], this.py[i], this.pz[i], this.tx[i], this.tz[i], this.rx[i], this.rz[i], i * this.spacing);
    }
  }

  /** Is arc length s inside a tunnel range? */
  tunnelAt(s) {
    const u = this.wrapS(s) / this.length;
    const tunnels = this.def.tunnels || [];
    for (const t of tunnels) {
      if (u >= t.start && u <= t.end) return t;
    }
    return null;
  }
  tunnelCovers(s) {
    return !!this.tunnelAt(s);
  }
}
