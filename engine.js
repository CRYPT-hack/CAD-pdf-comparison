function longLineMask(mask, w, h) {
  const out = new Uint8Array(mask.length),
    minH = Math.max(110, Math.floor(w * 0.14)),
    minV = Math.max(75, Math.floor(h * 0.18));
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      if (x < w && mask[y * w + x]) {
        if (start < 0) start = x;
      } else if (start >= 0) {
        if (x - start >= minH)
          for (let q = start; q < x; q++) out[y * w + q] = 1;
        start = -1;
      }
    }
  }
  for (let x = 0; x < w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      if (y < h && mask[y * w + x]) {
        if (start < 0) start = y;
      } else if (start >= 0) {
        if (y - start >= minV)
          for (let q = start; q < y; q++) out[q * w + x] = 1;
        start = -1;
      }
    }
  }
  return out;
}
function distance(mask, w, h, max) {
  const far = max + 1,
    out = new Uint8Array(mask.length);
  out.fill(far);
  for (let i = 0; i < out.length; i++) if (mask[i]) out[i] = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!out[i]) continue;
      let v = out[i];
      if (x && out[i - 1] + 1 < v) v = out[i - 1] + 1;
      if (y && out[i - w] + 1 < v) v = out[i - w] + 1;
      if (x && y && out[i - w - 1] + 1 < v) v = out[i - w - 1] + 1;
      if (x + 1 < w && y && out[i - w + 1] + 1 < v) v = out[i - w + 1] + 1;
      out[i] = Math.min(v, far);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!out[i]) continue;
      let v = out[i];
      if (x + 1 < w && out[i + 1] + 1 < v) v = out[i + 1] + 1;
      if (y + 1 < h && out[i + w] + 1 < v) v = out[i + w] + 1;
      if (x + 1 < w && y + 1 < h && out[i + w + 1] + 1 < v)
        v = out[i + w + 1] + 1;
      if (x && y + 1 < h && out[i + w - 1] + 1 < v) v = out[i + w - 1] + 1;
      out[i] = Math.min(v, far);
    }
  return out;
}
// Full-sheet image pairs only. Fit rigid motion first, then similarity and bounded affine fits. Score
// both directions so that an insertion or deletion cannot win by cropping.
function scanAlignment(a, b, w, h, initial) {
  if (initial.score === 0 || w < 180 || h < 180) return null;
  const n = w * h,
    cx = w / 2,
    cy = h / 2,
    span = Math.max(w, h);
  const cap = Math.max(5, Math.ceil(span / 250));
  function boundary(mask) {
    const edge = new Uint8Array(n);
    let count = 0;
    for (let y = 2; y < h - 2; y++)
      for (let x = 2, i = y * w + 2; x < w - 2; x++, i++) {
        if (
          mask[i] &&
          !(mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w])
        ) {
          edge[i] = 1;
          count++;
        }
      }
    if (count < 500 || count > n * 0.32) return null;
    // Deterministic sampling over the whole sheet. Split into disjoint
    // fitting and validation points to reject a local or repetitive fit.
    const fit = [],
      check = [];
    let k = 0,
      next = 0;
    for (let i = 0; i < n; i++)
      if (edge[i] && k++ >= next) {
        const x = (i % w) + 0.5,
          y = Math.floor(i / w) + 0.5;
        ((fit.length + check.length) % 8 === 6 ? check : fit).push(x, y);
        next += Math.max(1, count / 5600);
      }
    return { fit, check, dist: distance(edge, w, h, cap) };
  }
  const first = boundary(a),
    second = boundary(b);
  if (!first || !second) return null;
  function similarity(angle, x, y, zoom = 1) {
    const rad = (angle * Math.PI) / 180,
      c = zoom * Math.cos(rad),
      s = zoom * Math.sin(rad);
    return {
      a: c,
      b: s,
      c: -s,
      d: c,
      e: cx + x - c * cx + s * cy,
      f: cy + y - s * cx - c * cy,
      angle,
      x,
      y,
      kind: "AUTO",
    };
  }
  function loss(points, dist, m, step) {
    let total = 0;
    for (let i = 0; i < points.length; i += step) {
      const x = points[i],
        y = points[i + 1],
        u = Math.floor(m.a * x + m.c * y + m.e),
        v = Math.floor(m.b * x + m.d * y + m.f);
      total +=
        u < 0 || v < 0 || u >= w || v >= h
          ? cap
          : Math.min(cap, dist[v * w + u]);
    }
    return total / Math.ceil(points.length / step);
  }
  function score(m, step = 2, key = "fit") {
    const det = m.a * m.d - m.b * m.c;
    if (!(det > 0)) return Infinity;
    const inv = {
      a: m.d / det,
      b: -m.b / det,
      c: -m.c / det,
      d: m.a / det,
      e: (m.c * m.f - m.d * m.e) / det,
      f: (m.b * m.e - m.a * m.f) / det,
    };
    return (
      0.5 *
      (loss(first[key], second.dist, m, step) +
        loss(second[key], first.dist, inv, step))
    );
  }
  const identity = similarity(0, 0, 0);
  const baseline = Math.min(
    score(initial, 2, "check"),
    score(identity, 2, "check"),
  );
  if (baseline < 0.25) return null;
  let best = identity;
  const unit = span / 1500;
  for (const [turn, offset, radius, stride] of [
    [0.2, 2 * unit, 7, 14],
    [0.05, 0.5 * unit, 4, 6],
    [0.0125, 0.125 * unit, 4, 2],
  ]) {
    const centre = best;
    let min = score(centre, stride);
    for (let i = -radius; i <= radius; i++) {
      const angle = centre.angle + i * turn;
      if (Math.abs(angle) > 1.5) continue;
      for (let j = -radius; j <= radius; j++)
        for (let k = -radius; k <= radius; k++) {
          const m = similarity(
            angle,
            centre.x + j * offset,
            centre.y + k * offset,
          );
          const s = score(m, stride);
          if (s < min) {
            min = s;
            best = m;
          }
        }
    }
  }
  const rigidError = score(best, 2, "check");
  const rigidFit =
    Math.abs(best.angle) >= 0.05 &&
    rigidError <= baseline * 0.65 &&
    rigidError <= 0.8
      ? best
      : null;
  // Keep a good rigid fit. Avoid explaining a new local detail by scaling
  // the entire drawing. All steps are in the original page coordinate frame.
  const ceiling = Math.min(baseline, rigidError);
  if (ceiling < 0.32) return rigidFit;
  let fit = identity,
    logScale = 0;
  // Search log(scale) so swapping A and B gives the same scale limits.
  // Strides are even because each point occupies two array elements.
  for (const [turn, offset, zoomStep, radius, zRadius, stride] of [
    [0.2, 2 * unit, 0.005, 7, 4, 54],
    [0.05, 0.5 * unit, 0.00125, 4, 3, 18],
    [0.0125, 0.125 * unit, 0.0003125, 3, 3, 6],
    [0.003125, 0.03125 * unit, 0.000078125, 2, 2, 2],
  ]) {
    const centre = fit,
      baseZoom = logScale;
    let min = score(centre, stride);
    for (let z = -zRadius; z <= zRadius; z++) {
      const exponent = baseZoom + z * zoomStep;
      if (Math.abs(exponent) > 0.020001) continue;
      const zoom = Math.exp(exponent);
      for (let i = -radius; i <= radius; i++) {
        const angle = centre.angle + i * turn;
        if (Math.abs(angle) > 1.5) continue;
        for (let j = -radius; j <= radius; j++)
          for (let k = -radius; k <= radius; k++) {
            const m = similarity(
              angle,
              centre.x + j * offset,
              centre.y + k * offset,
              zoom,
            );
            const value = score(m, stride);
            if (value < min) {
              min = value;
              fit = m;
              logScale = exponent;
            }
          }
      }
    }
  }
  // Require a spatially distributed improvement on held-out points. An
  // enlargement confined to one viewport must not set the page transform.
  const quadrants = [[], [], [], []];
  for (let i = 0; i < first.check.length; i += 2) {
    const x = first.check[i],
      y = first.check[i + 1];
    quadrants[Number(x >= cx) + 2 * Number(y >= cy)].push(x, y);
  }
  function supports(candidate, alternatives) {
    let support = 0;
    for (const q of quadrants) {
      if (q.length < 48) continue;
      const prior = Math.min(
        ...alternatives.map((m) => loss(q, second.dist, m, 2)),
      );
      const current = loss(q, second.dist, candidate, 2);
      if (current <= 0.8 && current + 0.08 < prior) support++;
    }
    return support >= 3;
  }
  const uniformError = score(fit, 2, "check");
  const simpler = [identity, initial, best];
  let fallback = rigidFit;
  if (
    Math.abs(logScale) >= 0.002 &&
    uniformError <= Math.min(0.65, ceiling * 0.65) &&
    supports(fit, simpler)
  ) {
    fit.scanScale = Math.exp(logScale);
    fallback = fit;
  }
  const priorError = Math.min(ceiling, uniformError);
  if (priorError < 0.34) return fallback;

  // Non-square sampling pitch and paper feed skew need two extra degrees
  // of freedom. Search the X and Y equations separately, keeping a common
  // symmetric cost. Centering prevents small slopes from acting like shifts.
  function affine(a, b, c, d, x, y) {
    return {
      a,
      b,
      c,
      d,
      x,
      y,
      e: cx + x - a * cx - c * cy,
      f: cy + y - b * cx - d * cy,
      kind: "AUTO",
    };
  }
  function refine(seed) {
    let m = seed;
    for (const [delta, shift, radius, stride] of [
      [0.004, 2 * unit, 5, 30],
      [0.002, unit, 3, 14],
      [0.00075, 0.375 * unit, 3, 6],
      [0.00025, 0.125 * unit, 3, 2],
      [0.00008, 0.04 * unit, 2, 2],
    ]) {
      for (const horizontal of [true, false]) {
        const o = m;
        let error = score(o, stride);
        for (let i = -radius; i <= radius; i++)
          for (let j = -radius; j <= radius; j++)
            for (let k = -radius; k <= radius; k++) {
              const candidate = horizontal
                ? affine(
                    o.a + i * delta,
                    o.b,
                    o.c + j * delta,
                    o.d,
                    o.x + k * shift,
                    o.y,
                  )
                : affine(
                    o.a,
                    o.b + j * delta,
                    o.c,
                    o.d + i * delta,
                    o.x,
                    o.y + k * shift,
                  );
              if (
                Math.abs(candidate.a - 1) > 0.023 ||
                Math.abs(candidate.d - 1) > 0.023 ||
                Math.abs(candidate.b) > 0.04 ||
                Math.abs(candidate.c) > 0.04
              )
                continue;
              const next = score(candidate, stride);
              if (next < error) {
                m = candidate;
                error = next;
              }
            }
      }
    }
    return m;
  }
  const m = refine(fit);
  // Polar rotation and principal stretches (singular values). Test the
  // inverse against the same limits, independent of the order of A and B.
  const mean = Math.hypot(m.a + m.d, m.b - m.c) / 2,
    halfGap = Math.hypot(m.a - m.d, m.b + m.c) / 2;
  const angle = (Math.atan2(m.b - m.c, m.a + m.d) * 180) / Math.PI;
  const sx = Math.hypot(m.a, m.b),
    sy = Math.hypot(m.c, m.d);
  const skew = (Math.asin((m.a * m.c + m.b * m.d) / (sx * sy)) * 180) / Math.PI;
  if (
    halfGap < 0.001 ||
    mean - halfGap < Math.exp(-0.02) ||
    mean + halfGap > Math.exp(0.02) ||
    Math.abs(angle) > 1.5 ||
    Math.abs(skew) > 0.65 ||
    score(m, 2, "check") > Math.min(0.6, priorError * 0.65) ||
    !supports(m, [...simpler, fit])
  )
    return fallback;
  m.angle = angle;
  m.scanScale = Math.sqrt(m.a * m.d - m.b * m.c);
  m.scanAffine = { sx, sy, skew };
  return m;
}

// A comparison is undefined beyond either page. A resampling kernel can
// also span the edge. Preserve those regions for review, never count them
// as proven removals or use them to infer a changed measurement.
function markScanCoverage(changes, diff, w, m, aw, ah, bw, bh) {
  if (!m.optical && !m.scanAffine && !m.scanScale && !m.angle) return;
  for (const box of changes) {
    let unsupported = 0,
      total = 0;
    for (let y = box.y; y < box.y + box.h; y++)
      for (let x = box.x; x < box.x + box.w; x++) {
        const i = y * w + x;
        if (!diff.all[i]) continue;
        const { x: u, y: v } = m.optical
          ? opticalPoint(m.optical, x + 0.5, y + 0.5)
          : {
              x: m.a * (x + 0.5) + m.c * (y + 0.5) + m.e,
              y: m.b * (x + 0.5) + m.d * (y + 0.5) + m.f,
            };
        if (
          Math.min(
            x + 0.5,
            y + 0.5,
            aw - x - 0.5,
            ah - y - 0.5,
            u,
            v,
            bw - u,
            bh - v,
          ) < 1.5
        )
          unsupported++;
        total++;
      }
    if (total && unsupported >= total * 0.8) {
      box.suggestion = "Scan coverage";
      box.evidence =
        "Near the scan boundary. Verify the uncropped originals for missing ink.";
      box.drift = true;
    }
  }
}

// A fixed white-paper threshold can make aged paper look like solid ink.
// Require similar backgrounds on both sides. Sensitivity 8+ opts out.
function scanPaperCut(pa, pb, sensitivity) {
  if (sensitivity >= 8) return;
  function background(p) {
    const hist = new Uint32Array(256);
    let n = 0;
    for (let i = 0; i < p.length; i += 124) {
      hist[(p[i] * 3 + p[i + 1] * 4 + p[i + 2]) >> 3]++;
      n++;
    }
    let sum = 0;
    for (let i = 0; i < 256; i++) if ((sum += hist[i]) >= n * 0.6) return i;
  }
  const a = background(pa),
    b = background(pb);
  if (Math.max(a, b) > 240 || Math.min(a, b) < 185 || Math.abs(a - b) > 8)
    return;
  return Math.max(150, Math.min(a, b) - 44 + 3 * (sensitivity - 6));
}
// Interpolation can lighten a thin stroke just past the ink threshold.
// Only reconcile weak pixels with a nearby matching contrast on BOTH sheets.
// Preserve isolated marks, strong edits and the stricter sensitivity modes.
function reconcileScanEdges(diff, grayA, grayB, w, h, sensitivity, paperCut) {
  if (sensitivity >= 8) return 0;
  const threshold = paperCut ?? 186 + 5 * sensitivity;
  let count = 0;
  for (let i = 0; i < diff.all.length; i++) {
    // Black linework on a shaded or hatched area can fall below the binary
    // threshold on both sides. Require a dark core and no nearby counterpart.
    if (
      paperCut &&
      !diff.all[i] &&
      Math.min(grayA[i], grayB[i]) < 52 &&
      Math.abs(grayA[i] - grayB[i]) > 74
    ) {
      const x = i % w,
        y = Math.floor(i / w),
        old = grayA[i] < grayB[i],
        other = old ? grayB : grayA;
      if (x >= 2 && x < w - 2 && y >= 2 && y < h - 2) {
        let min = 255;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++)
            min = Math.min(min, other[i + dy * w + dx]);
        if (min > 100) {
          diff.all[i] = 1;
          (old ? diff.oldOnly : diff.newOnly)[i] = 1;
        }
      }
      continue;
    }
    if (!diff.all[i]) continue;
    const old = diff.oldOnly[i],
      src = old ? grayA : grayB,
      dst = old ? grayB : grayA;
    if (src[i] < threshold - (paperCut ? 60 : 48)) continue;
    const x = i % w,
      y = Math.floor(i / w);
    if (x < 2 || x >= w - 2 || y < 2 || y >= h - 2) continue;
    let light = 0,
      dark = 255;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const v = dst[i + dy * w + dx];
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) dark = Math.min(dark, v);
        light = Math.max(light, v);
      }
    if (
      dark < threshold ||
      dark > threshold + (paperCut ? 34 : 22) ||
      light - dark < (paperCut ? 9 : 12) ||
      dark - src[i] > (paperCut ? 58 : 40)
    )
      continue;
    diff.all[i] = diff.newOnly[i] = diff.oldOnly[i] = 0;
    count++;
  }
  return count;
}
// A thickened line can have the same binary neighbors on both sheets.
// Recover coherent local darkening after allowing for interpolation noise.
// A shifted edge usually gives opposing differences, which cancel here.
function recoverScanStrokes(diff, a, b, w, h) {
  let count = 0;
  for (let y = 2; y < h - 2; y++)
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (
        diff.all[i] ||
        Math.abs(a[i] - b[i]) < 60 ||
        Math.min(a[i], b[i]) > 155
      )
        continue;
      let sum = 0,
        abs = 0;
      for (let v = -2; v <= 2; v++)
        for (let u = -2; u <= 2; u++) {
          const j = i + v * w + u,
            d = b[j] - a[j];
          sum += d;
          abs += Math.abs(d);
        }
      if (
        Math.abs(sum) < 4 * 255 ||
        Math.abs(sum) < 0.85 * abs ||
        sum * (b[i] - a[i]) <= 0
      )
        continue;
      diff.strong ??= new Uint8Array(w * h);
      diff.strong[i] = diff.all[i] = 1;
      (sum > 0 ? diff.oldOnly : diff.newOnly)[i] = 1;
      count++;
    }
  return count;
}
function similarScanTexture(src, other, origin, stride, threshold) {
  // JPEG and resampling can push very faint shared texture across the ink cut.
  // Require the same local tone and contrast on both sides. A single different
  // dark pixel or a consistent gain/loss of ink vetoes the entire match.
  let loA = 255,
    loB = 255,
    hiA = 0,
    hiB = 0,
    absolute = 0,
    signed = 0;
  for (let v = -2; v <= 3; v++)
    for (let u = -2; u <= 3; u++) {
      const j = origin + v * stride + u;
      const left = src[j],
        right = other[j],
        delta = left - right;
      if (Math.abs(delta) > 24) return false;
      signed += delta;
      absolute += Math.abs(delta);
      loA = Math.min(loA, left);
      hiA = Math.max(hiA, left);
      loB = Math.min(loB, right);
      hiB = Math.max(hiB, right);
    }
  return (
    Math.max(loA, loB) <= threshold + 6 &&
    Math.abs(loA - loB) <= 12 &&
    Math.min(hiA - loA, hiB - loB) >= 10 &&
    absolute <= 36 * 8 &&
    Math.abs(signed) <= 36 * 4
  );
}
// Check every flagged pixel on both original pages at 2x. Preserve the
// entire candidate if any stroke or texture lacks a counterpart.
function corroboratedStroke(box, diff, w, h, a, b, threshold) {
  if (box.drift || box.pixels > 128 || box.w * box.h > 12000) return false;
  const stride = 2 * w;
  if (a.length !== 4 * w * h || b.length !== a.length) return false;
  let seen = 0;
  for (let y = box.y; y < box.y + box.h; y++)
    for (let x = box.x; x < box.x + box.w; x++) {
      const i = y * w + x;
      if (!diff.all[i]) continue;
      if (diff.strong?.[i]) return false;
      if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) return false;
      const src = diff.oldOnly[i] ? a : b,
        other = diff.oldOnly[i] ? b : a;
      let minA = 255,
        minB = 255,
        maxA = 0,
        maxB = 0;
      for (let v = -2; v <= 3; v++)
        for (let u = -2; u <= 3; u++) {
          const j = (2 * y + v) * stride + 2 * x + u;
          if (v >= -1 && v <= 2 && u >= -1 && u <= 2)
            minA = Math.min(minA, src[j]);
          minB = Math.min(minB, other[j]);
          maxA = Math.max(maxA, src[j]);
          maxB = Math.max(maxB, other[j]);
        }
      if (
        (minA > threshold ||
          minB > threshold + 10 ||
          maxA - minA < 18 ||
          maxB - minB < 18 ||
          minB - minA > 45) &&
        !similarScanTexture(
          src,
          other,
          2 * y * stride + 2 * x,
          stride,
          threshold,
        )
      )
        return false;
      seen++;
    }
  return seen > 0;
}
function compareInk(
  a,
  b,
  lineA,
  lineB,
  w,
  h,
  roi,
  sensitivity = 6,
  standard = false,
) {
  // Standard has half the linear resolution of High. At the default setting
  // a 2 px tolerance would erase fine bends still visible in the export.
  const radius =
      sensitivity >= 8 || (standard && sensitivity >= 6)
        ? 1
        : sensitivity <= 3
          ? 3
          : 2,
    wireRadius = Math.max(6, radius + 3),
    da = distance(a, w, h, wireRadius),
    db = distance(b, w, h, wireRadius),
    oldOnly = new Uint8Array(w * h),
    newOnly = new Uint8Array(w * h),
    all = new Uint8Array(w * h);
  const rx = roi ? Math.floor(roi.x * w) : 0,
    ry = roi ? Math.floor(roi.y * h) : 0,
    rw = roi ? Math.ceil(roi.w * w) : w,
    rh = roi ? Math.ceil(roi.h * h) : h;
  for (let y = ry; y < Math.min(h, ry + rh); y++)
    for (let x = rx; x < Math.min(w, rx + rw); x++) {
      const i = y * w + x;
      if (a[i] && db[i] > (lineA[i] ? wireRadius : radius)) {
        oldOnly[i] = 1;
        all[i] = 1;
      }
      if (b[i] && da[i] > (lineB[i] ? wireRadius : radius)) {
        newOnly[i] = 1;
        all[i] = 1;
      }
    }
  return { all, oldOnly, newOnly };
}
function bridge(mark, w, h) {
  const out = new Uint8Array(mark);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (mark[i]) continue;
      if (
        (mark[i - 1] && mark[i + 1]) ||
        (mark[i - w] && mark[i + w]) ||
        (mark[i - w - 1] && mark[i + w + 1]) ||
        (mark[i - w + 1] && mark[i + w - 1])
      )
        out[i] = 1;
    }
  return out;
}
function flagDrift(changes, w, h) {
  for (const box of changes) {
    const density = box.pixels / (box.w * box.h),
      thinWide = box.w > w * 0.42 && box.h < h * 0.12 && density < 0.17,
      thinTall = box.h > h * 0.42 && box.w < w * 0.12 && density < 0.17,
      wholeSheet = box.w > w * 0.75 && box.h > h * 0.75 && density < 0.055;
    box.drift = thinWide || thinTall || wholeSheet;
  }
  return changes;
}
// Fine CAD text such as a revision description can be only a few rendered pixels wide.
// Build components on a 3 px grid, then tighten every result to the real changed ink.
// This avoids both missed title-block text and boxes floating over blank cell padding.
const FINE_CELL = 3,
  FINE_MIN_PIXELS = 2,
  FINE_PAD = 2;
function mergeTightChanges(boxes) {
  if (boxes.length > 3000)
    throw new Error(
      "Too many separate marks. Check alignment or select a smaller comparison window.",
    );
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j],
          gapX = Math.max(
            0,
            Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w),
          ),
          gapY = Math.max(
            0,
            Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h),
          );
        if ((gapX <= 14 && gapY <= 4) || (gapY <= 8 && gapX <= 4)) {
          const x = Math.min(a.x, b.x),
            y = Math.min(a.y, b.y),
            right = Math.max(a.x + a.w, b.x + b.w),
            bottom = Math.max(a.y + a.h, b.y + b.h);
          boxes[i] = {
            x,
            y,
            w: right - x,
            h: bottom - y,
            pixels: a.pixels + b.pixels,
          };
          boxes.splice(j, 1);
          changed = true;
          break outer;
        }
      }
  }
  return boxes;
}
function changesFromMask(diff, w, h) {
  const gw = Math.ceil(w / FINE_CELL),
    gh = Math.ceil(h / FINE_CELL),
    counts = new Uint16Array(gw * gh);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (diff[y * w + x])
        counts[((y / FINE_CELL) | 0) * gw + ((x / FINE_CELL) | 0)]++;
  let mark = new Uint8Array(gw * gh);
  for (let i = 0; i < mark.length; i++) if (counts[i]) mark[i] = 1;
  mark = bridge(mark, gw, gh);
  const seen = new Uint8Array(mark.length),
    queue = new Int32Array(mark.length),
    out = [];
  for (let start = 0; start < mark.length; start++) {
    if (!mark[start] || seen[start]) continue;
    let head = 0,
      tail = 0,
      cx0 = gw,
      cy0 = gh,
      cx1 = 0,
      cy1 = 0;
    queue[tail++] = start;
    seen[start] = 1;
    while (head < tail) {
      const i = queue[head++],
        x = i % gw,
        y = (i / gw) | 0;
      cx0 = Math.min(cx0, x);
      cx1 = Math.max(cx1, x);
      cy0 = Math.min(cy0, y);
      cy1 = Math.max(cy1, y);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx,
            yy = y + dy,
            ni = yy * gw + xx;
          if (
            xx >= 0 &&
            yy >= 0 &&
            xx < gw &&
            yy < gh &&
            mark[ni] &&
            !seen[ni]
          ) {
            seen[ni] = 1;
            queue[tail++] = ni;
          }
        }
    }
    let x0 = w,
      y0 = h,
      x1 = -1,
      y1 = -1,
      pixels = 0;
    for (let y = cy0 * FINE_CELL; y < Math.min(h, (cy1 + 1) * FINE_CELL); y++)
      for (let x = cx0 * FINE_CELL; x < Math.min(w, (cx1 + 1) * FINE_CELL); x++)
        if (diff[y * w + x]) {
          pixels++;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (pixels >= FINE_MIN_PIXELS) {
      const left = Math.max(0, x0 - FINE_PAD),
        top = Math.max(0, y0 - FINE_PAD),
        right = Math.min(w, x1 + 1 + FINE_PAD),
        bottom = Math.min(h, y1 + 1 + FINE_PAD);
      out.push({ x: left, y: top, w: right - left, h: bottom - top, pixels });
    }
  }
  return mergeTightChanges(out).sort((a, b) => b.pixels - a.pixels);
}
function parsePages(value, max) {
  const raw = value.trim();
  if (!raw || /^all$/i.test(raw))
    return Array.from({ length: max }, (_, i) => i + 1);
  const pages = new Set();
  for (const part of raw.split(",")) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) return [];
    const start = Number(match[1]),
      end = Number(match[2] ?? match[1]);
    if (start < 1 || end < start || end > max) return [];
    for (let i = start; i <= end; i++) pages.add(i);
  }
  return [...pages].sort((a, b) => a - b);
}
function csvEscape(value) {
  let text = String(value ?? "");
  if (/^\s*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
// Conservative sheet identifiers. Return no suggestion when references compete.
function drawingId(label, strings) {
  const clean = (s) =>
    String(s || "")
      .toUpperCase()
      .replace(/[‐‑–—]/g, "-")
      .trim();
  const code = /^[A-Z]{1,4}[-.]?\d{3,5}(?:\.\d{1,3})?[A-Z]?$/;
  const pdfLabel = clean(label);
  if (code.test(pdfLabel)) return pdfLabel;
  const ids = new Set();
  for (const s of strings) {
    const words = clean(s)
      .replace(/\s*-\s*/g, "-")
      .split(/[\s,;|:/()]+/);
    for (const word of words) if (code.test(word)) ids.add(word);
    if (ids.size > 1) return "";
  }
  return [...ids][0] || "";
}
// Match the printed plan index AND sheet ordinal. A cross-reference or a
// dimension elsewhere on the page cannot supply a title block identifier.
// null = no such layout; empty string = layout found but unsafe to infer.
function indexedSheetId(runs) {
  const band = runs.filter(
    (t) => !t.rotated && t.l > 0.55 && t.t > 0.72 && t.b > t.t,
  );
  const indices = band.filter((t) => /^INDEX$/i.test(t.s));
  const sheets = band.filter((t) => /^SHEET$/i.test(t.s));
  if (!indices.length || !sheets.length) return null;
  if (indices.length !== 1 || sheets.length !== 1) return "";
  const index = indices[0],
    sheet = sheets[0];
  const center = (t) => (t.l + t.r) / 2;
  const delta = center(sheet) - center(index);
  const height = Math.max(index.b - index.t, sheet.b - sheet.t);
  if (
    delta < 0.02 ||
    delta > 0.18 ||
    Math.abs(index.t - sheet.t) > height * 0.7
  )
    return "";
  const under = (head, t) =>
    t.t >= head.b &&
    t.t - head.b < height * 4 &&
    Math.abs(center(t) - center(head)) < delta * 0.48;
  const codes = band.filter(
    (t) => under(index, t) && /^\d{3}[-–]\d{3}$/.test(t.s),
  );
  if (codes.length !== 1) return "";
  const page = band
    .filter((t) => under(sheet, t) && Math.abs(t.t - codes[0].t) < height)
    .sort((a, b) => a.l - b.l)
    .map((t) => t.s)
    .join("")
    .replace(/\s+/g, "");
  const digits = /^(\d{1,3})of(\d{1,3})$/i.exec(page);
  if (!digits || +digits[1] < 1 || +digits[1] > +digits[2]) return "";
  return codes[0].s.replace("–", "-") + " / " + Number(digits[1]);
}
function suggestPairs(A, B, order = false) {
  const index = (list) => {
    const ids = new Map();
    list.forEach((id, i) => {
      if (id) ids.set(id, ids.has(id) ? null : i + 1);
    });
    return ids;
  };
  const a = index(A),
    b = index(B);
  return A.map((id, i) => {
    if (order) return i < B.length ? i + 1 : null;
    return id && a.get(id) && b.get(id) ? b.get(id) : null;
  });
}
function mappedSheets(A, B, choices) {
  if (A.length !== choices.length) throw Error("Incomplete sheet map");
  const used = new Set();
  const rows = choices.map((p, i) => {
    if (p !== null) {
      if (!Number.isInteger(p) || p < 1 || p > B.length || used.has(p))
        throw Error("Duplicate or invalid revised sheet");
      used.add(p);
    }
    return { pageA: i + 1, pageB: p, idA: A[i], idB: p ? B[p - 1] : "" };
  });
  B.forEach((id, i) => {
    if (!used.has(i + 1))
      rows.push({ pageA: null, pageB: i + 1, idA: "", idB: id });
  });
  return rows;
}
function switchPair(choices, index, pageB) {
  const next = choices.slice();
  const used = pageB ? next.indexOf(pageB) : -1;
  if (used >= 0) next[used] = next[index];
  next[index] = pageB;
  return next;
}
function issueGroups(results) {
  const list = [];
  for (const item of results) {
    const groups = new Map();
    item.changes.forEach((box, i) => {
      const ref = String(box.ref || "")
        .trim()
        .toUpperCase();
      if (!ref || box.decision === "Noise") return;
      if (!groups.has(ref))
        groups.set(ref, {
          item,
          ref,
          regions: [],
          decisions: new Set(),
          notes: new Set(),
        });
      const group = groups.get(ref);
      group.regions.push(i + 1);
      group.decisions.add(box.decision || "Unreviewed");
      if (box.note?.trim()) group.notes.add(box.note.trim());
    });
    list.push(
      ...Array.from(groups.values()).sort((a, b) =>
        a.ref.localeCompare(b.ref, "en", { numeric: true }),
      ),
    );
  }
  return list;
}

function evidenceWindow(boxes, pageWidth) {
  const x0 = Math.min(...boxes.map((b) => b.x)),
    y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)),
    y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const width = Math.max(
    0.14 * pageWidth,
    (x1 - x0) * 1.4,
    ((y1 - y0) * 1.4 * 5) / 3,
  );
  return {
    x: (x0 + x1 - width) / 2,
    y: (y0 + y1 - (width * 3) / 5) / 2,
    width,
  };
}
const REVIEW_TYPES = [
  "Added",
  "Removed",
  "Moved",
  "Resized",
  "Substitution",
  "Tag",
  "Dimension",
  "Text",
  "Revision",
  "Alignment",
  "Other",
];
function validatedEntries(data, key, count) {
  if (data?.format !== "redline-review/1" || data.key !== key)
    throw Error(
      "Checkpoint mismatch. Use the same two PDFs, settings and sheet pairs.",
    );
  if (!Array.isArray(data.entries) || data.entries.length !== count)
    throw Error("Wrong region count in checkpoint.");
  return data.entries.map((e) => {
    if (
      !e ||
      typeof e.ref !== "string" ||
      e.ref.length > 32 ||
      typeof e.note !== "string" ||
      e.note.length > 600 ||
      !["Confirmed", "Needs check", "Unreviewed", "Noise"].includes(e.decision)
    )
      throw Error("Invalid review record. No changes were applied.");
    const reviewType = e.reviewType === undefined ? "" : e.reviewType;
    if (reviewType !== "" && !REVIEW_TYPES.includes(reviewType))
      throw Error("Invalid change type. No changes were applied.");
    const impact = e.impact === undefined ? "Pending" : e.impact;
    const estimateLine = e.estimateLine === undefined ? "" : e.estimateLine;
    if (
      ![
        "Pending",
        "Priced",
        "No cost impact",
        "Awaiting clarification",
      ].includes(impact) ||
      typeof estimateLine !== "string" ||
      estimateLine.length > 120
    )
      throw Error("Invalid estimate record. No changes were applied.");
    return {
      ref: e.ref,
      note: e.note,
      decision: e.decision,
      reviewType,
      impact,
      estimateLine,
    };
  });
}
if (typeof module !== "undefined")
  module.exports = {
    changesFromMask,
    compareInk,
    scanAlignment,
    markScanCoverage,
    recoverScanStrokes,
    corroboratedStroke,
    scanPaperCut,
    reconcileScanEdges,
    longLineMask,
    flagDrift,
    parsePages,
    csvEscape,
    drawingId,
    indexedSheetId,
    suggestPairs,
    mappedSheets,
    switchPair,
    issueGroups,
    evidenceWindow,
    validatedEntries,
  };
