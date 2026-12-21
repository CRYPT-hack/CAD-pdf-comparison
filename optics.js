// Pixel centers in A map into B. Perspective is projective, followed by a
// smooth parabolic displacement across each axis (shallow page bow).
function opticalPoint(model, x, y) {
  const { p, cx, cy, r } = model,
    u = (x - cx) / r,
    v = (y - cy) / r;
  const z = 1 + (p[6] * u + p[7] * v) / r;
  let X = cx + (r * u + p[0] + p[1] * u + p[2] * v) / z + p[8] * v * v;
  let Y = cy + (r * v + p[3] + p[4] * u + p[5] * v) / z + p[9] * u * u;
  if (model.axis === "x") {
    X += p[10] * u ** 3;
    Y += p[11] * v * u * u + p[12] * u ** 4;
  } else if (model.axis === "y") {
    Y += p[10] * v ** 3;
    X += p[11] * u * v * v + p[12] * v ** 4;
  }
  return { x: X, y: Y };
}

// Normal equations for either parameter set, with diagonal damping and pivoting.
function opticalStep(rows) {
  const n = rows.length;
  for (let i = 0; i < n; i++) rows[i][i] += rows[i][i] * 0.0001 + 1e-5;
  for (let i = 0; i < n; i++) {
    let k = i;
    for (let j = i + 1; j < n; j++)
      if (Math.abs(rows[j][i]) > Math.abs(rows[k][i])) k = j;
    [rows[i], rows[k]] = [rows[k], rows[i]];
    const pivot = rows[i][i];
    for (let j = i; j <= n; j++) rows[i][j] /= pivot;
    for (let t = 0; t < n; t++)
      if (t !== i) {
        const c = rows[t][i];
        for (let j = i; j <= n; j++) rows[t][j] -= c * rows[i][j];
      }
  }
  return rows.map((row) => row[n]);
}

function opticalSample(p, w, h, x, y) {
  if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return 255;
  const i = Math.floor(x),
    j = Math.floor(y),
    k = j * w + i;
  x -= i;
  y -= j;
  return (
    (1 - y) * ((1 - x) * p[k] + x * p[k + 1]) +
    y * ((1 - x) * p[k + w] + x * p[k + w + 1])
  );
}

function opticalHalf(p, w, h) {
  const W = w >> 1,
    H = h >> 1,
    q = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = 2 * y * w + 2 * x;
      q[y * W + x] = (p[k] + p[k + 1] + p[k + w] + p[k + w + 1] + 2) >> 2;
    }
  return q;
}

function fitOptics(a, b, w, h, base) {
  if (
    base.score === 0 ||
    Math.min(w, h) < 420 ||
    w * h !== a.length ||
    a.length !== b.length
  )
    return null;
  const cx = w / 2,
    cy = h / 2,
    r = Math.max(cx, cy),
    unit = r / 750;

  // Alternate spatial tiles are reserved for testing the fit. Do not
  // choose a transform from the changed detail alone.
  const held = (x, y) =>
    (Math.floor((x * 12) / w) + 3 * Math.floor((y * 12) / h)) % 5 === 0;
  const probes = [[], [], [], []];
  const step = Math.max(1, Math.floor(Math.min(w, h) / 630));
  for (let y = 4; y < h - 4; y += step)
    for (let x = 4; x < w - 4; x += step) {
      if (!held(x, y)) continue;
      const i = y * w + x;
      if (
        a[i] < 235 &&
        Math.abs(a[i - 1] - a[i + 1]) + Math.abs(a[i - w] - a[i + w]) > 28
      ) {
        probes[+(x >= cx) + 2 * (y >= cy)].push(x + 0.5, y + 0.5, a[i]);
      }
    }
  const groups = probes.filter((q) => q.length >= 135);
  if (groups.length < 3) return null;
  function error(q, fn) {
    let sum = 0;
    for (let i = 0; i < q.length; i += 3) {
      const { x, y } = fn(q[i], q[i + 1]);
      sum += Math.min(
        105,
        Math.abs(opticalSample(b, w, h, x - 0.5, y - 0.5) - q[i + 2]),
      );
    }
    return (3 * sum) / q.length;
  }
  const priors = groups.map((q) =>
    Math.min(
      error(q, (x, y) => ({ x, y })),
      error(q, (x, y) => ({
        x: base.a * x + base.c * y + base.e,
        y: base.b * x + base.d * y + base.f,
      })),
    ),
  );
  if (priors.filter((e) => e > 23).length < 3) return null;
  const pyramid = [{ a, b, w, h, k: 1 }];
  while (true) {
    const t = pyramid.at(-1);
    if (Math.min(t.w, t.h) < 112 || t.k >= 16 * unit) break;
    pyramid.push({
      a: opticalHalf(t.a, t.w, t.h),
      b: opticalHalf(t.b, t.w, t.h),
      w: t.w >> 1,
      h: t.h >> 1,
      k: t.k * 2,
    });
  }
  pyramid.reverse();
  // Try the lower-order model first. A strong cylindrical fit is allowed
  // only if it beats the existing alignment in distributed, reserved tiles.
  const mild = solve(null);
  if (mild) return mild;
  const candidates = ["x", "y"]
    .map(seed)
    .filter(Boolean)
    .sort((a, b) => a.loss - b.loss);
  for (const start of candidates) {
    const result = solve(start);
    if (result) return result;
  }
  return null;

  // At coarse resolution, search both bend directions. The first cubic
  // term approximates arc foreshortening. The depth term changes the
  // apparent length of lines parallel to the cylinder axis.
  function seed(axis) {
    const horiz = axis === "x",
      extent = (horiz ? cx : cy) / r;
    const t = pyramid.find((t) => t.k <= 8 * unit) || pyramid[0];
    const anchors = [];
    for (let y = 1; y < t.h - 1; y++)
      for (let x = 1; x < t.w - 1; x++) {
        const X = (x + 0.5) * t.k,
          Y = (y + 0.5) * t.k;
        const k = y * t.w + x;
        if (t.a[k] > 243 || held(X, Y)) continue;
        anchors.push([X, Y, t.a[k]]);
      }
    if (anchors.length < 100) return null;
    let best = null;
    const stride = Math.max(1, Math.floor(anchors.length / 2800));
    for (const bend of [-50, -35, -23, 23, 35, 50])
      for (const depth of [-0.052, -0.026, 0, 0.026, 0.052])
        for (const compression of [-0.026, 0, 0.026])
          for (const offset of [-0.5, 0, -1]) {
            const p = Array(13).fill(0);
            p[horiz ? 9 : 8] = (bend * unit) / extent ** 2;
            p[horiz ? 3 : 0] = offset * bend * unit;
            p[10] = (r * (depth + compression)) / extent ** 2;
            p[11] = (r * depth) / extent ** 2;
            const m = { p, axis, cx, cy, r };
            let loss = 0;
            for (let i = 0; i < anchors.length; i += stride) {
              const [x, y, a] = anchors[i];
              const q = opticalPoint(m, x, y);
              loss += Math.min(
                65,
                Math.abs(
                  a -
                    opticalSample(
                      t.b,
                      t.w,
                      t.h,
                      q.x / t.k - 0.5,
                      q.y / t.k - 0.5,
                    ),
                ),
              );
            }
            if (!best || loss < best.loss) best = { ...m, loss };
          }
    return best;
  }
  function solve(start) {
    const axis = start?.axis,
      n = axis ? 13 : 10;
    const model = {
        cx,
        cy,
        r,
        axis,
        p: start ? start.p.slice() : Array(n).fill(0),
      },
      p = model.p;
    // Iteratively reweighted least squares with the reference gradients.
    // The Cauchy weight bounds the influence of ink that exists on one page only.
    for (const t of pyramid) {
      const pixels = [],
        stride = Math.max(1, Math.floor(Math.sqrt((t.w * t.h) / 250000)));
      for (let y = 2; y < t.h - 2; y += stride)
        for (let x = 2; x < t.w - 2; x += stride) {
          const X = (x + 0.5) * t.k,
            Y = (y + 0.5) * t.k;
          if (held(X, Y)) continue;
          const i = y * t.w + x,
            gx = (t.a[i + 1] - t.a[i - 1]) * 0.5,
            gy = (t.a[i + t.w] - t.a[i - t.w]) * 0.5;
          if (Math.abs(gx) + Math.abs(gy) < 7) continue;
          pixels.push(X, Y, gx, gy, t.a[i]);
        }
      if (pixels.length < 500) continue;
      const sample = 5 * Math.max(1, Math.ceil(pixels.length / 70000));
      for (let iter = 0; iter < 12; iter++) {
        const rows = Array.from({ length: n }, () => new Float64Array(n + 1));
        for (let i = 0; i < pixels.length; i += sample) {
          const x = pixels[i],
            y = pixels[i + 1],
            gx = pixels[i + 2],
            gy = pixels[i + 3];
          const pt = opticalPoint(model, x, y);
          const residual =
            pixels[i + 4] -
            opticalSample(t.b, t.w, t.h, pt.x / t.k - 0.5, pt.y / t.k - 0.5);
          const u = (x - cx) / r,
            v = (y - cy) / r,
            g = -gx * u - gy * v;
          const jac = [
            gx,
            gx * u,
            gx * v,
            gy,
            gy * u,
            gy * v,
            g * u,
            g * v,
            gx * v * v,
            gy * u * u,
          ];
          if (axis === "x") jac.push(gx * u ** 3, gy * v * u * u, gy * u ** 4);
          else if (axis === "y")
            jac.push(gy * v ** 3, gx * u * v * v, gx * v ** 4);
          jac.push(residual);
          const weight = 1 / (1 + (residual / 55) ** 2);
          for (let j = 0; j < n; j++) {
            const coeff = jac[j] * weight,
              row = rows[j];
            for (let k = 0; k <= n; k++) row[k] += coeff * jac[k];
          }
        }
        const delta = opticalStep(rows);
        const norm = Math.max(...delta.map(Math.abs));
        if (!Number.isFinite(norm)) return null;
        const gain = Math.min(0.85, 1.2 / Math.max(0.001, norm)) * t.k;
        for (let j = 0; j < n; j++) p[j] += gain * delta[j];
        if (norm * gain < 0.018 * unit) break;
      }
    }
    const perspective = Math.hypot(p[6], p[7]) / r;
    const bow = Math.max(
      Math.abs(
        p[8] * (cy / r) ** 2 + (axis === "y" ? p[12] * (cy / r) ** 4 : 0),
      ),
      Math.abs(
        p[9] * (cx / r) ** 2 + (axis === "x" ? p[12] * (cx / r) ** 4 : 0),
      ),
    );
    if (axis) {
      const extent = (axis === "x" ? cx : cy) / r;
      if (
        bow < 14 * unit ||
        Math.abs(p[12]) * extent ** 4 > 16 * unit ||
        Math.max(...p.slice(0, 8).map(Math.abs)) > r * 0.085
      )
        return null;
    }
    if (
      perspective > 0.021 ||
      bow > (axis ? 60 : 15) * unit ||
      (perspective < 0.0018 && bow < 1.35 * unit) ||
      Math.max(...p.map(Math.abs)) > r * (axis ? 0.29 : 0.05)
    )
      return null;
    // Guard against folds, excessive local stretch and implausible displacement.
    const steps = axis ? 10 : 4;
    for (let y = 0; y <= steps; y++)
      for (let x = 0; x <= steps; x++) {
        const u = (x * w) / steps,
          v = (y * h) / steps;
        const pt = opticalPoint(model, u, v),
          dx = opticalPoint(model, u + 1, v),
          dy = opticalPoint(model, u, v + 1);
        const A = dx.x - pt.x,
          B = dx.y - pt.y,
          C = dy.x - pt.x,
          D = dy.y - pt.y;
        const s = Math.hypot(A + D, B - C) / 2,
          d = Math.hypot(A - D, B + C) / 2;
        if (
          Math.hypot(pt.x - u, pt.y - v) > (axis ? 95 : 32) * unit ||
          s - d < (axis ? 0.74 : 0.94) ||
          s + d > (axis ? 1.32 : 1.06) ||
          A * D - B * C <= 0
        )
          return null;
      }
    const errors = groups.map((q) =>
      error(q, (x, y) => opticalPoint(model, x, y)),
    );
    if (
      errors.filter((e, i) => e < priors[i] * (axis ? 0.64 : 0.76) && e <= 40)
        .length < 3 ||
      errors.some((e, i) => e > priors[i] + 4)
    )
      return null;
    return {
      ...base,
      kind: "AUTO",
      optical: { ...model, perspective, bow },
      scanScale: undefined,
      scanAffine: undefined,
      angle: undefined,
    };
  }
}
// Backward sampling avoids holes. Coefficients are always in the original
// comparison coordinate frame, including at twice the display resolution.
function rectifyRGBA(source, dest, w, h, model, k) {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const pt = opticalPoint(model, (x + 0.5) / k, (y + 0.5) / k);
      const u = pt.x * k - 0.5,
        v = pt.y * k - 0.5,
        i = Math.floor(u),
        j = Math.floor(v);
      const to = 4 * (y * w + x),
        from = 4 * (j * w + i),
        dx = u - i,
        dy = v - j;
      dest[to + 3] = 255;
      if (i < 0 || j < 0 || i + 1 >= w || j + 1 >= h) {
        dest[to] = dest[to + 1] = dest[to + 2] = 255;
        continue;
      }
      for (let c = 0; c < 3; c++) {
        const l = from + c,
          m = l + 4 * w;
        dest[to + c] =
          (1 - dy) * ((1 - dx) * source[l] + dx * source[l + 4]) +
          dy * ((1 - dx) * source[m] + dx * source[m + 4]);
      }
    }
}
if (typeof module !== "undefined")
  module.exports = { opticalPoint, fitOptics, rectifyRGBA };
