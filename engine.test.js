const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  longLineMask,
  compareInk,
  changesFromMask,
  flagDrift,
  parsePages,
  csvEscape,
} = require("./engine.js");
const w = 512,
  h = 384;
const blank = new Uint8Array(w * h);
function square(x, y, size) {
  const ink = blank.slice();
  for (let i = y; i < y + size; i++) ink.fill(1, i * w + x, i * w + x + size);
  return ink;
}
function detect(a, b, level = 6, roi = null) {
  const { all } = compareInk(
    a,
    b,
    longLineMask(a, w, h),
    longLineMask(b, w, h),
    w,
    h,
    roi,
    level,
  );
  return flagDrift(changesFromMask(all, w, h), w, h);
}
test("isolated added squares at 16 offsets per size", () => {
  for (const size of [2, 3, 4, 5, 6])
    for (let x = 100; x < 104; x++)
      for (let y = 100; y < 104; y++) {
        const regions = detect(blank, square(x, y, size));
        assert.equal(regions.length, 1);
        assert.equal(regions[0].pixels, size * size);
      }
});
test("single pixel ignored, deleted 2px square at page edge retained", () => {
  assert.equal(detect(square(1, 1, 1), blank).length, 0);
  assert.equal(detect(square(w - 2, h - 2, 2), blank).length, 1);
});
test("base tolerance and increasing sensitivity", () => {
  const q = square(100, 100, 20);
  for (const shift of [0, 1, 2, 3, 4, 5])
    assert.equal(
      detect(q, square(100 + shift, 100, 20)).length,
      shift <= 2 ? 0 : 2,
    );
  assert.equal(detect(q, square(102, 100, 20), 8).length, 2);
  assert.equal(detect(q, square(103, 100, 20), 3).length, 0);
});
test("exclude changes outside compare window", () => {
  assert.equal(
    detect(blank, square(100, 100, 30), 6, { x: 0.5, y: 0, w: 0.5, h: 1 })
      .length,
    0,
  );
});
test("low density whole-sheet candidates remain reviewable", () => {
  const changes = flagDrift([{ x: 0, y: 0, w, h, pixels: 100 }], w, h);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].drift, true);
});
test("parse only valid page selections", () => {
  assert.deepEqual(parsePages("All", 3), [1, 2, 3]);
  assert.deepEqual(parsePages("3, 1-2, 2", 3), [1, 2, 3]);
  for (const raw of ["0", "a", "3-2", "1,", "1-1000000000000", "1,7"])
    assert.deepEqual(parsePages(raw, 3), []);
});
test("CSV quotes, formulas and multiline notes", () => {
  assert.equal(csvEscape('red, "door"\nwall'), '"red, ""door""\nwall"');
  for (const raw of [" =10+2", "@cmd", "-2", "+2", "\ttext"])
    assert.ok(csvEscape(raw).startsWith("\"'"));
});
