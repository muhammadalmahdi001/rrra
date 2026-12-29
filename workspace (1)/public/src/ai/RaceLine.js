// APEX VELOCITY — Racing line optimisation & speed profile generation.
// The racing line is computed by minimising the curvature energy of a laterally offset
// path inside the track bounds (a classic minimum-curvature racing line), then a
// forward/backward pass derives a physically plausible speed profile for each car.

const G = 9.81;
const RHO = 1.2;

export function buildRacingLine(geom) {
  const N = geom.count;
  const M = Math.min(240, N);
  const step = N / M; // samples per control node
  const half = geom.width / 2;
  const maxOff = Math.max(1.5, half - 2.0);
  const h = geom.length / M; // metres between control nodes

  const cx = new Float32Array(M), cz = new Float32Array(M), rx = new Float32Array(M), rz = new Float32Array(M), ry = new Float32Array(M);
  for (let m = 0; m < M; m++) {
    const i = Math.round(m * step) % N;
    cx[m] = geom.px[i]; cz[m] = geom.pz[i]; rx[m] = geom.rx[i]; rz[m] = geom.rz[i]; ry[m] = geom.py[i];
  }
  const o = new Float32Array(M);
  const reg1 = 0.022;   // pull toward centre
  const reg2 = 0.09;    // smoothness between neighbouring nodes

  // Quadratic energy E(o) = sum |A_i|^2 + regularisation, where A_i is the second difference of
  // the offset path P_i = C_i + R_i * o_i.  Its gradient is linear in o, so we solve for the exact
  // minimum with conjugate gradients (fast, no tuning) and then clamp to the corridor.
  const gradAt = (arr, out) => {
    const px = new Float32Array(M), pz = new Float32Array(M), ax = new Float32Array(M), az = new Float32Array(M);
    for (let m = 0; m < M; m++) { px[m] = cx[m] + rx[m] * arr[m]; pz[m] = cz[m] + rz[m] * arr[m]; }
    for (let m = 0; m < M; m++) {
      const a = (m - 1 + M) % M, b = (m + 1) % M;
      ax[m] = px[b] - 2 * px[m] + px[a];
      az[m] = pz[b] - 2 * pz[m] + pz[a];
    }
    for (let m = 0; m < M; m++) {
      const am = (m - 1 + M) % M, ap = (m + 1) % M;
      const vx = ax[am] - 2 * ax[m] + ax[ap];
      const vz = az[am] - 2 * az[m] + az[ap];
      out[m] = 2 * (rx[m] * vx + rz[m] * vz) + 2 * reg1 * arr[m] + 2 * reg2 * (2 * arr[m] - arr[am] - arr[ap]);
    }
  };
  const zeros = new Float32Array(M);
  const g0 = new Float32Array(M);
  gradAt(zeros, g0);
  // Conjugate gradient for H o = -g0, with H v = gradAt(v) - g0.
  const x = new Float32Array(M), r = new Float32Array(M), pvec = new Float32Array(M), Ap = new Float32Array(M), gtmp = new Float32Array(M);
  for (let m = 0; m < M; m++) { r[m] = -g0[m]; pvec[m] = r[m]; }
  let rs = 0; for (let m = 0; m < M; m++) rs += r[m] * r[m];
  const rs0 = rs;
  for (let iter = 0; iter < 260; iter++) {
    if (rs < rs0 * 1e-11) break;
    gradAt(pvec, gtmp);
    let pAp = 0;
    for (let m = 0; m < M; m++) { Ap[m] = gtmp[m] - g0[m]; pAp += pvec[m] * Ap[m]; }
    if (pAp <= 1e-12) break;
    const alpha = rs / pAp;
    for (let m = 0; m < M; m++) { x[m] += alpha * pvec[m]; r[m] -= alpha * Ap[m]; }
    let rsNew = 0; for (let m = 0; m < M; m++) rsNew += r[m] * r[m];
    const beta = rsNew / rs;
    for (let m = 0; m < M; m++) pvec[m] = r[m] + beta * pvec[m];
    rs = rsNew;
  }
  for (let m = 0; m < M; m++) o[m] = Math.max(-maxOff, Math.min(maxOff, x[m]));
  // Light smoothing after clamping for a graceful, drivable line
  for (let pass = 0; pass < 2; pass++) {
    const cp = o.slice();
    for (let m = 0; m < M; m++) {
      const t = 0.25 * cp[(m - 1 + M) % M] + 0.5 * cp[m] + 0.25 * cp[(m + 1) % M];
      o[m] = Math.max(-maxOff, Math.min(maxOff, t));
    }
  }

  // Expand control offsets to every sample (smooth interpolation) and compute line geometry.
  const offsets = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const f = i / step;
    const m0 = Math.floor(f) % M, m1 = (m0 + 1) % M;
    const t = f - Math.floor(f);
    const st = t * t * (3 - 2 * t);
    offsets[i] = o[m0] + (o[m1] - o[m0]) * st;
  }
  // light smoothing
  for (let pass = 0; pass < 2; pass++) {
    const copy = offsets.slice();
    for (let i = 0; i < N; i++) {
      offsets[i] = (copy[(i - 1 + N) % N] + 2 * copy[i] + copy[(i + 1) % N]) * 0.25;
    }
  }
  const lx = new Float32Array(N), lz = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    lx[i] = geom.px[i] + geom.rx[i] * offsets[i];
    lz[i] = geom.pz[i] + geom.rz[i] * offsets[i];
  }
  const curvature = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 3 + N) % N, b = (i + 3) % N;
    const h1x = lx[i] - lx[a], h1z = lz[i] - lz[a];
    const h2x = lx[b] - lx[i], h2z = lz[b] - lz[i];
    const yaw1 = Math.atan2(h1x, h1z), yaw2 = Math.atan2(h2x, h2z);
    let d = yaw2 - yaw1;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const ds = Math.hypot(h1x, h1z) * 0.5 + Math.hypot(h2x, h2z) * 0.5;
    curvature[i] = d / Math.max(ds, 0.01);
  }
  const curvatureSmooth = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let sum = 0;
    for (let k = -2; k <= 2; k++) sum += curvature[(i + k + N) % N];
    curvatureSmooth[i] = sum / 5;
  }
  const heading = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    heading[i] = Math.atan2(lx[b] - lx[a], lz[b] - lz[a]);
  }
  return { offsets, lx, lz, ly: geom.py, curvature: curvatureSmooth, heading, maxOffset: maxOff, controlOffsets: o, controlCount: M };
}

function stepH(h, sweepIndex) {
  // coordinate-descent step schedule in metres (relative to node spacing)
  const fracs = [0.2, 0.09, 0.04][sweepIndex] || 0.02;
  return Math.max(0.18, h * fracs);
}

/**
 * Build a speed profile (m/s) for a specific car on a racing line.
 */
export function buildSpeedProfile(geom, line, spec, surfaceGrip = 1) {
  const N = geom.count;
  const ds = geom.spacing;
  const mu = spec.grip * surfaceGrip;
  const aLatBase = mu * G;
  const cDf = 0.5 * RHO * (spec.downforce * 1.55) / spec.mass; // lateral downforce term coefficient
  const vTop = spec.topSpeed / 3.6;
  const brakeAccel = spec.brakeG * G * (0.52 + 0.48 * surfaceGrip) * 0.86;
  const powerW = spec.power * 1000 * 0.88;
  const mass = spec.mass;
  const driveW = spec.drive === 'AWD' ? 0.8 : 0.68;
  const tracBase = mu * G * driveW * spec.launch;
  const speeds = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const k = Math.abs(line.curvature[i]);
    let v = vTop * 1.04;
    if (k > 1e-4) {
      // v^2 = (aLatBase + cDf*v^2)/k  =>  v^2 = aLatBase / (k - cDf)
      const denom = k - cDf;
      v = denom > 1e-4 ? Math.sqrt(aLatBase / denom) : vTop * 1.04;
    }
    speeds[i] = Math.min(v, vTop * 1.04);
  }
  // backward braking pass (two wraps for closed loop)
  for (let pass = 0; pass < 2; pass++) {
    for (let step = N - 1; step >= 0; step--) {
      const i = step;
      const j = (i + 1) % N;
      const vmaxNext = Math.sqrt(speeds[j] * speeds[j] + 2 * brakeAccel * ds);
      if (speeds[i] > vmaxNext) speeds[i] = vmaxNext;
    }
  }
  // forward acceleration pass
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const p = (i - 1 + N) % N;
      const v = Math.max(speeds[p], 4);
      const aPow = powerW / (mass * Math.max(v, 9));
      const aAcc = Math.min(aPow, tracBase);
      const vmaxHere = Math.sqrt(speeds[p] * speeds[p] + 2 * aAcc * ds);
      if (speeds[i] > vmaxHere) speeds[i] = Math.min(speeds[i], vmaxHere);
    }
  }
  return speeds;
}

/** Create a lighter per-driver copy scaled by a skill/aggression factor. */
export function scaleSpeedProfile(profile, scale) {
  const out = new Float32Array(profile.length);
  for (let i = 0; i < profile.length; i++) out[i] = profile[i] * scale;
  return out;
}
