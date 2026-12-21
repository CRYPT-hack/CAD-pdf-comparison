const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fitOptics, opticalPoint, rectifyRGBA } = require("./optics.js");
const w = 880,
  h = 630,
  base = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, kind: "AUTO" };
function page(map = (x, y) => [x, y]) {
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [i, j] = map(x + 0.5, y + 0.5);
      data[y * w + x] =
        i < 20 || j < 20 || i > w - 20 || j > h - 20
          ? 255
          : (i % 47 < 2.2 && j % 78 > 9) ||
              (j % 65 < 2.8 && i % 128 > 13) ||
              ((i + j) % 31 < 2 && j % 139 < 30)
            ? 20
            : 255;
    }
  return data;
}
test("recover a projective term and smooth bend without using the changed patch", () => {
  const a = page();
  for (const [tilt, bow] of [
    [0.009, 0],
    [0, -5],
    [-0.008, 4],
  ]) {
    const map = (x, y) => {
      const u = x - w / 2,
        v = y - h / 2,
        z = 1 + (tilt * u) / (w / 2);
      return [
        w / 2 + u / z - 1.3,
        h / 2 + v / z + bow * (u / (w / 2)) ** 2 + 1.1,
      ];
    };
    const b = page(map);
    for (let y = 200; y < 260; y++) b.fill(0, y * w + 290, y * w + 350);
    const m = fitOptics(a, b, w, h, base);
    assert.ok(m?.optical, JSON.stringify([tilt, bow]));
    let worst = 0;
    for (let x = 60; x < w; x += 110)
      for (let y = 30; y < h; y += 80) {
        const p = opticalPoint(m.optical, x, y);
        const [u, v] = map(p.x, p.y);
        worst = Math.max(worst, Math.hypot(u - x, v - y));
      }
    assert.ok(worst < 0.9, String(worst));
  }
});
test("identical pages, a shifted detail and blank inputs cannot authorize a nonlinear warp", () => {
  const a = page(),
    b = page((x, y) => (x < 430 && y < 300 ? [x - 5, y + 2] : [x, y]));
  for (const im of [a, b, new Uint8Array(a.length).fill(255)])
    assert.equal(fitOptics(a, im, w, h, base), null);
});
test("backward sampling preserves color channels at both output scales", () => {
  const src = new Uint8ClampedArray(4 * 10 * 8),
    out = src.slice();
  for (let i = 0; i < 80; i++) src.set([i, 180, 50, 255], 4 * i);
  for (const k of [1, 2]) {
    rectifyRGBA(
      src,
      out,
      10,
      8,
      { cx: 5, cy: 4, r: 5, p: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
      k,
    );
    assert.deepEqual([...out.slice(48, 52)], [12 + k, 180, 50, 255]);
    assert.deepEqual([...out.slice(36, 40)], [255, 255, 255, 255]);
  }
});
test("strong curvature on either axis recovers interior coordinates away from a real edit", () => {
  const a = page();
  for (const axis of ["x", "y"]) {
    const uRadius = (axis === "x" ? w : h) / 2;
    const rise = axis === "x" ? 21 : -18;
    const map = (x, y) => {
      const u = (axis === "x" ? x : y) / uRadius - 1;
      const across = axis === "x" ? y - h / 2 : x - w / 2;
      // Generate the inverse map via a circular arc, independently of the
      // polynomial estimator. Displace the middle and the edges oppositely.
      const angle = 0.34;
      const arc = Math.asin(angle * u) / angle;
      const depth = (1 - Math.cos(angle * arc)) / (1 - Math.cos(angle));
      const q = uRadius * (1 + arc);
      const s = across * (1 + 0.021 * depth) - rise * (depth - 0.46);
      return axis === "x" ? [q, h / 2 + s] : [w / 2 + s, q];
    };
    const b = page(map);
    for (let y = 200; y < 240; y++) b.fill(0, y * w + 290, y * w + 350);
    const fit = fitOptics(a, b, w, h, base);
    assert.equal(fit?.optical?.axis, axis);
    let worst = 0;
    for (let y = 42; y < h - 35; y += 55)
      for (let x = 40; x < w - 32; x += 60) {
        const pt = opticalPoint(fit.optical, x, y);
        const [u, v] = map(pt.x, pt.y);
        worst = Math.max(worst, Math.hypot(u - x, v - y));
      }
    assert.ok(worst < 1, axis + " error " + worst);
  }
});
