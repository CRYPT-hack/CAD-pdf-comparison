const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  compareInk,
  longLineMask,
  flagDrift,
  changesFromMask,
} = require("./engine.js");
const { classifyRegions, alignedText, pairLabels } = require("./classify.js");

const w = 512,
  h = 320;
function mask(...blocks) {
  const out = new Uint8Array(w * h);
  for (const [x, y, width, height] of blocks)
    for (let row = y; row < y + height; row++)
      out.fill(1, row * w + x, row * w + x + width);
  return out;
}
const label = (text, x = 50, y = 48) => ({ text, x, y, w: 20, h: 14 });
function detect(a, b, before = [], after = [], roi) {
  const comparison = compareInk(
    a,
    b,
    longLineMask(a, w, h),
    longLineMask(b, w, h),
    w,
    h,
    roi,
  );
  const boxes = flagDrift(changesFromMask(comparison.all, w, h), w, h);
  return classifyRegions({ boxes, before, after, a, b, comparison, w, h, roi });
}
test("known additions, deletions and modifications reverse correctly", () => {
  const a = mask([90, 90, 17, 19], [400, 150, 21, 21]);
  const b = mask([190, 190, 12, 12], [405, 150, 21, 21]);
  // Nearby edges can be separate flags. Use one mixed patch with overlapping strokes.
  const mixed = detect(mask([50, 57, 15, 3]), mask([57, 50, 3, 15]));
  assert.deepEqual(
    mixed.map((x) => x.suggestion),
    ["Mixed ink"],
  );
  for (const [old, next, first, second] of [
    [a, b, "Removed ink", "Added ink"],
    [b, a, "Added ink", "Removed ink"],
  ]) {
    const list = detect(old, next);
    assert.equal(list.find((f) => f.x === 88).suggestion, first);
    assert.equal(list.find((f) => f.x === 188).suggestion, second);
  }
  assert.equal(detect(a, a).length, 0);
});
test("pair only unique equal shapes and keep both review flags", () => {
  const a = mask([40, 50, 14, 16]),
    b = mask([210, 60, 14, 16]);
  const matches = detect(a, b);
  assert.deepEqual(
    matches.map((x) => x.suggestion),
    ["Possible move", "Possible move"],
  );
  assert.match(matches[0].evidence, /region 2/);
  assert.ok(
    detect(a, mask([210, 60, 14, 16], [260, 60, 14, 16])).every(
      (x) => x.suggestion !== "Possible move",
    ),
  );
  assert.ok(
    detect(a, b, [], [], { x: 0, y: 0, w: 1, h: 1 }).every(
      (x) => x.suggestion !== "Possible move",
    ),
  );
});
test("recover a changed small value missed by geometry, exclude hidden or out-of-window text", () => {
  const a = mask([50, 50, 10, 8]),
    b = mask([50, 50, 10, 8], [60, 52, 1, 6]);
  const previous = [label("1200")],
    revised = [label("1250")];
  assert.equal(detect(a, b).length, 0);
  const result = detect(a, b, previous, revised);
  assert.equal(result.length, 1);
  assert.equal(result[0].suggestion, "Value changed");
  assert.match(result[0].evidence, /1200 → 1250/);
  assert.equal(detect(a, a, previous, revised).length, 0);
  assert.equal(
    detect(a, b, previous, revised, { x: 0.5, y: 0, w: 0.5, h: 1 }).length,
    0,
  );
});
test("transformed text uses all four corners and ignores ambiguous overlaps", () => {
  const t = alignedText([label("D1")], {
    a: 0,
    b: 1,
    c: -1,
    d: 0,
    e: 150,
    f: 5,
  });
  assert.deepEqual(t, [{ text: "D1", x: 88, y: 55, w: 14, h: 20 }]);
  assert.equal(pairLabels([label("D1")], [label("D2"), label("D3")]).length, 0);
  assert.equal(pairLabels([label("D1"), label("D2")], [label("D3")]).length, 0);
  assert.equal(pairLabels([label("D1")], [label("D2", 175)]).length, 0);
});
test("do not suppress ambiguous tiny marks or broad alignment drift", () => {
  assert.equal(
    detect(mask(), mask([120, 60, 2, 2]))[0].suggestion,
    "Uncertain",
  );
  const a = mask([20, 80, 440, 1]),
    b = mask([20, 88, 440, 1]);
  assert.ok(detect(a, b).some((f) => f.suggestion === "Check alignment"));
});

test("footer stamp fragments are grouped by position, keeping both fields reviewable", () => {
  const a = mask([55, 301, 5, 8], [94, 301, 5, 8], [307, 301, 5, 8]);
  const field = (text, x) => ({ text, x, y: 299, w: 53, h: 13 });
  const out = detect(
    a,
    mask(),
    [field("FY 2022-23", 50), field("FY 2022-23", 300)],
    [field("FY 2023-24", 50), field("FY 2023-24", 300)],
  );
  assert.equal(out.length, 2);
  assert.ok(out.every((r) => r.suggestion === "Issue year"));
  assert.ok(out.some((r) => r.x <= 55 && r.x + r.w >= 99));
  const drawing = detect(
    mask([53, 50, 6, 7]),
    mask(),
    [label("10/04/25")],
    [label("11/04/25")],
  );
  assert.equal(drawing[0].suggestion, "Text changed");
});
test("a single displaced letter is evidence of a label shift, not an object move", () => {
  const a = mask([52, 49, 10, 11]),
    b = mask([58, 49, 10, 11]);
  const old = [{ text: "C", x: 52, y: 49, w: 10, h: 11 }];
  const next = [{ ...old[0], x: 58 }];
  assert.equal(detect(a, b, old, next)[0].suggestion, "Label shifted");
  assert.notEqual(
    detect(a, b, old, [...next, ...next])[0].suggestion,
    "Label shifted",
  );
});
test("a dimension qualifier is distinct from a new measurement", () => {
  const a = mask([50, 57, 15, 3]),
    b = mask([57, 50, 3, 15]);
  assert.equal(
    detect(a, b, [label("200 mm")], [label("200 mm Min.")])[0].suggestion,
    "Dimension qualifier",
  );
  assert.notEqual(
    detect(a, b, [label("200 mm")], [label("220 mm Min.")])[0].suggestion,
    "Dimension qualifier",
  );
});
test("a reference needs a stable citation, mixed ink and unique local evidence", () => {
  const a = mask([50, 57, 15, 3]),
    b = mask([57, 50, 3, 15]);
  const old = label("See ASTM A 36."),
    next = label("See ASTM A36 and ISO 9001.");
  assert.match(detect(a, b, [old], [next])[0].evidence, /ISO 9001|See ASTM/);
  // Use full notes, which are deliberately excluded from short text matching.
  old.text +=
    " some additional instructions for installing precast panels in accordance with the drawings.";
  next.text +=
    " some additional instructions for installing precast panels in accordance with the drawings.";
  assert.match(detect(a, b, [old], [next])[0].evidence, /Added ISO 9001/);
  assert.match(detect(b, a, [next], [old])[0].evidence, /Removed ISO 9001/);
  for (const prior of [
    [],
    [label("See ASTM A 36.", 200)],
    [old, label("ISO 9001", 200)],
  ])
    assert.equal(detect(a, b, prior, [next])[0].suggestion, "Mixed ink");
});
test("tie a changed component value only to its stable, unique reference", () => {
  const old = label("220k/R0603"),
    next = label("100k/R0603"),
    ref = label("R52", 50, 29);
  const a = mask([50, 57, 15, 3]),
    b = mask([57, 50, 3, 15]);
  const compare = (left, right) =>
    detect(a, b, [old, ...left], [next, ...right])[0];
  const hit = compare([ref], [ref]);
  assert.equal(hit.suggestion, "Component value changed");
  assert.match(hit.evidence, /^R52 · 220k\/R0603 → 100k\/R0603/);
  for (const other of [
    [],
    [label("R53", 50, 29)],
    [ref, label("R54", 53, 29)],
    [label("R52", 140, 29)],
  ])
    assert.notEqual(
      compare([ref], other).suggestion,
      "Component value changed",
    );
});
test("a corrupt diameter glyph remains unknown and a simultaneous load edit is not called diameter-only", () => {
  const a = mask([50, 57, 15, 3]),
    b = mask([57, 50, 3, 15]);
  const old = label('8 ~ ƀ" Ø, strand at 24 kips'),
    next = label('8 ~ 0.52" Ø, strand at 24 kips');
  const hit = detect(a, b, [old], [next])[0];
  assert.equal(hit.suggestion, "Diameter callout changed");
  assert.match(hit.evidence, /verify old glyph in crop → 0.52/);
  assert.doesNotMatch(hit.evidence, /ƀ/);
  next.text = next.text.replace("24", "26");
  assert.notEqual(
    detect(a, b, [old], [next])[0].suggestion,
    "Diameter callout changed",
  );
});

test("printed length, notation and qualifiers use different evidence", () => {
  const a = mask([50, 57, 15, 3]),
    b = mask([57, 50, 3, 15]);
  for (const [left, right, expected] of [
    ["200 mm", "201 mm", "Dimension changed"],
    ["200 mm", "0.2 m", "Dimension notation"],
    ["0.30 m", "30 cm", "Dimension notation"],
    ["1'-6\"", "457.2 mm", "Dimension notation"],
    ["3½″", '3 1/2"', "Dimension notation"],
    ['3 1/2"', '3 1/4"', "Dimension changed"],
    ['1/4"', "6.35 mm max.", "Dimension qualifier"],
    ["250 mm min", "25 cm max.", "Dimension qualifier"],
    ["200", "205", "Value changed"],
  ]) {
    for (const [x, y] of [
      [left, right],
      [right, left],
    ]) {
      const result = detect(a, b, [label(x)], [label(y)]);
      assert.equal(result[0]?.suggestion, expected, x + " → " + y);
      assert.ok(result[0].evidence.includes(x + " → " + y));
    }
    assert.deepEqual(detect(a, a, [label(left)], [label(right)]), []);
  }
  for (const text of [
    '3/0"',
    '5/4"',
    "1'-14\"",
    '⍰"',
    "R56",
    "REV 1",
    "5 ft 6 mm",
  ]) {
    assert.ok(
      !detect(a, b, [label(text)], [label('2"')])[0]?.suggestion.startsWith(
        "Dimension",
      ),
    );
  }
});

test("a split fraction needs a stable local stack and a visible limit", () => {
  const digits = [
    { x: 29, y: 47, w: 10, h: 9, text: "1" },
    { x: 39, y: 55, w: 10, h: 9, text: "4" },
  ];
  const start = { ...label('"'), w: 12 },
    end = { ...label('" - ƀ"'), w: 50 };
  const a = mask([51, 50, 6, 6]),
    b = mask([51, 50, 6, 6], [68, 49, 31, 12]);
  for (const reverse of [false, true]) {
    const old = [...digits, start],
      next = [...digits, end];
    const r = reverse ? detect(b, a, next, old) : detect(a, b, old, next);
    assert.equal(r[0].suggestion, "Dimension range");
    assert.match(r[0].evidence, /1\/4″ .*verify unreadable/);
    assert.ok(r[0].evidence.includes(reverse ? "removed" : "added"));
  }
  assert.notEqual(
    detect(a, b, [start], [...digits, end])[0].suggestion,
    "Dimension range",
  );
  assert.notEqual(
    detect(a, b, [...digits, start], [...digits, digits[0], end])[0].suggestion,
    "Dimension range",
  );
});
