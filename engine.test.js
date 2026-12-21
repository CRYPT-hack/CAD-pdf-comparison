const { test } = require("node:test");
const {
  registerIssues,
  readRegisterField,
  registerRuns,
} = require("./register.js");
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

const {
  drawingId,
  suggestPairs,
  mappedSheets,
  switchPair,
  issueGroups,
} = require("./engine.js");
test("sheet identification prefers explicit PDF labels and rejects ambiguous text", () => {
  assert.equal(drawingId("A-102", ["SEE E-101"]), "A-102");
  assert.equal(drawingId("1", ["E–201 / P01", "E-201"]), "E-201");
  assert.equal(drawingId(null, ["A-102", "A-103"]), "");
  assert.equal(drawingId(null, ["101", "D1", "L2", "P01"]), "");
});
test("match by ID across insertions, reordering, missing and duplicate sheets", () => {
  const a = ["E-101", "A-201", "A-202", "A-202", "", "S-100"];
  const b = ["X-102", "A-201", "E-101", "A-202", "S-100", "S-100"];
  const m = suggestPairs(a, b);
  assert.deepEqual(m, [3, 2, null, null, null, null]);
  const rows = mappedSheets(a, b, m);
  assert.equal(rows.length, 10);
  assert.deepEqual(
    rows.filter((r) => r.pageA === null).map((r) => r.pageB),
    [1, 4, 5, 6],
  );
  assert.deepEqual(suggestPairs(["", ""], [""], true), [1, null]);
});
test("manual remapping preserves a one-to-one relationship", () => {
  const m = switchPair([1, 2, 3], 0, 2);
  assert.deepEqual(m, [2, 1, 3]);
  assert.deepEqual(switchPair(m, 1, null), [2, null, 3]);
  assert.throws(() => mappedSheets(["", ""], ["", ""], [1, 1]));
  assert.throws(() => mappedSheets([""], [""], [2]));
});
test("issue references stay sheet-specific and exclude noise and unassigned flags", () => {
  const rows = issueGroups([
    {
      changes: [
        { ref: "r01", decision: "Confirmed", note: "Desk" },
        { ref: " R01 ", decision: "Needs check", note: "Desk" },
        { ref: "r01", decision: "Noise" },
        { note: "test" },
      ],
    },
    { changes: [{ ref: "R01" }] },
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].regions, [1, 2]);
  assert.deepEqual([...rows[0].decisions], ["Confirmed", "Needs check"]);
  assert.deepEqual([...rows[0].notes], ["Desk"]);
  assert.deepEqual(rows[1].regions, [1]);
});
const { evidenceWindow, validatedEntries } = require("./engine.js");
test("one aligned evidence window contains every mark in a group", () => {
  const boxes = [
    { x: 75, y: 40, w: 130, h: 4 },
    { x: 556, y: 1234, w: 5, h: 9 },
  ];
  const w = evidenceWindow(boxes, 2000);
  for (const b of boxes) {
    assert.ok(w.x < b.x && w.y < b.y);
    assert.ok(w.x + w.width > b.x + b.w && w.y + (w.width * 3) / 5 > b.y + b.h);
  }
});
test("checkpoint verification rejects mismatched sources and invalid records", () => {
  const row = { ref: "Q1", note: "entry", decision: "Needs check" };
  const data = {
    format: "redline-review/1",
    key: "hash",
    entries: [{ ...row, extra: true, x: 51 }],
  };
  assert.deepEqual(validatedEntries(data, "hash", 1), [
    { ...row, impact: "Pending", estimateLine: "", reviewType: "" },
  ]);
  assert.throws(() => validatedEntries(data, "other", 1), /mismatch/);
  assert.throws(() => validatedEntries(data, "hash", 2), /count/);
  for (const bad of [
    { note: 1 },
    { note: "a".repeat(601) },
    { ref: "a".repeat(33) },
    { decision: "Override" },
    { impact: "Approved" },
    { reviewType: "invented" },
    { estimateLine: "b".repeat(121) },
  ]) {
    assert.throws(
      () =>
        validatedEntries(
          { ...data, entries: [row, { ...row, ...bad }] },
          "hash",
          2,
        ),
      /Invalid/,
    );
  }
});
test("register field respects page order, line order, edge and rotation", () => {
  const box = { x: 0.1, y: 0.2, w: 0.5, h: 0.5 },
    a = { s: "34", l: 0.3, r: 0.4, t: 0.31, b: 0.38 },
    b = { s: "ID", l: 0.18, r: 0.25, t: 0.3, b: 0.37 };
  assert.deepEqual(
    readRegisterField(
      [
        a,
        b,
        { ...a, s: "P01", t: 0.5, b: 0.6 },
        { ...b, s: "not here", l: 0.8, r: 0.9 },
      ],
      box,
    ),
    { value: "ID 34 P01", clipped: false },
  );
  assert.equal(readRegisterField([{ ...a, r: 0.65 }], box).clipped, true);
  assert.equal(readRegisterField([{ ...a, rotated: true }], box).clipped, true);
  assert.equal(readRegisterField([], box).value, "");
});
test("register exceptions distinguish editions, sides and unreadable pages", () => {
  const row = (side, values) => ({
    side,
    values,
    clipped: [],
    changed: new Set(),
  });
  const rows = [
    row("A", ["X-01", "01"]),
    row("A", ["x-01 ", "02"]),
    row("B", ["X-01", "01"]),
    { ...row("B", ["", ""]), error: "No selectable text" },
  ];
  assert.deepEqual(registerIssues(rows, [0, 1]), [
    ["Repeated ID"],
    ["Repeated ID"],
    [],
    ["No selectable text", "Missing value"],
  ]);
  rows[0].clipped[1] = true;
  assert.deepEqual(registerIssues(rows, [1])[0], ["Check box edge"]);
  rows[0].changed.add(1);
  assert.deepEqual(registerIssues(rows, [1])[0], []);
});
test("PDF text coordinates account for scaled viewports and flipped page Y", () => {
  const page = { getViewport: () => ({ width: 400, height: 200, scale: 2 }) };
  const runs = registerRuns(
    page,
    { items: [{ str: " 001 ", width: 20 }, { str: " " }] },
    { transform: () => [20, 0, 0, -20, 200, 150] },
  );
  assert.deepEqual(runs, {
    aspect: 2,
    runs: [{ s: "001", l: 0.5, r: 0.6, t: 0.65, b: 0.75, rotated: false }],
  });
});
test("counts distinguish skipped rows, open decisions, noise and excluded IDs", () => {
  const { reviewCounts } = require("./projects.js");
  const actual = reviewCounts(
    [
      {
        status: "added",
        changes: [{ note: "SECRET", decision: "Needs check", ref: "E-201" }],
      },
      { status: "removed", changes: [{ ref: "   ", decision: "Confirmed" }] },
      { status: "changed", changes: [{ decision: "Noise" }, { x: 913 }] },
      { status: "same", changes: [] },
    ],
    { total: 6, roi: { x: 0.33 }, ignoreMarkup: false },
  );
  assert.deepEqual(actual, {
    mappedRows: 6,
    comparedRows: 4,
    skippedRows: 2,
    partialWindow: 1,
    colorFilter: 0,
    addedSheets: 1,
    removedSheets: 1,
    rowsWithOpenFlags: 2,
    totalFlags: 4,
    needsCheck: 1,
    unreviewed: 1,
    confirmed: 1,
    noise: 1,
    missingIssueId: 2,
    confirmedPricingGaps: 1,
  });
});

test("pricing gaps include unsupported price decisions and unconfirmed flags stay separate", () => {
  const { pricingGap } = require("./projects.js");
  const base = { decision: "Confirmed", impact: "Priced" };
  assert.equal(pricingGap(base), true);
  assert.equal(pricingGap({ ...base, estimateLine: "     " }), true);
  assert.equal(pricingGap({ ...base, estimateLine: "Lighting / 24" }), false);
  assert.equal(pricingGap({ ...base, impact: "No cost impact" }), true);
  assert.equal(
    pricingGap({
      ...base,
      impact: "No cost impact",
      estimateLine: "drafting note only",
    }),
    false,
  );
  assert.equal(pricingGap({ ...base, decision: "Noise" }), false);
  assert.equal(
    pricingGap({
      ...base,
      impact: "Awaiting clarification",
      estimateLine: "RFI 03",
    }),
    true,
  );
});

test("indexed title block, split sheet numbers, invalid and conflicting fields", () => {
  const { indexedSheetId } = require("./engine.js");
  const cell = (s, x, y, w = 0.01) => ({
    s,
    l: x - w / 2,
    r: x + w / 2,
    t: y,
    b: y + 0.008,
  });
  const headers = [cell("INDEX", 0.88, 0.93), cell("SHEET", 0.94, 0.93)];
  const sheet = [
    cell("123-045", 0.88, 0.951),
    cell("1", 0.929, 0.951),
    cell("of", 0.94, 0.951),
    cell("3", 0.951, 0.951),
  ];
  assert.equal(
    indexedSheetId([...headers, ...sheet, cell("322-112", 0.8, 0.8)]),
    "123-045 / 1",
  );
  assert.equal(
    indexedSheetId([...headers, sheet[0], cell("02 of 15", 0.94, 0.951)]),
    "123-045 / 2",
  );
  assert.equal(
    indexedSheetId([...headers, sheet[0], cell("4 of 2", 0.94, 0.951)]),
    "",
  );
  assert.equal(
    indexedSheetId([...headers, ...sheet, cell("222-000", 0.884, 0.951)]),
    "",
  );
  assert.equal(indexedSheetId(sheet), null);
  assert.equal(
    indexedSheetId(
      [...headers, ...sheet].map((t) => ({ ...t, rotated: true })),
    ),
    null,
  );
});
test("Standard detail searches for fine bends without overriding lower sensitivity", () => {
  const a = square(100, 100, 12),
    b = square(102, 100, 12);
  const diff = (level, standard) =>
    compareInk(a, b, blank, blank, w, h, null, level, standard).all.some(
      Boolean,
    );
  assert.equal(diff(6, false), false);
  assert.equal(diff(6, true), true);
  assert.equal(diff(4, true), false);
  assert.equal(
    compareInk(a, b, a, b, w, h, null, 6, true).all.some(Boolean),
    false,
  );
});
test("schematic numbers require an unambiguous document and valid sheet ordinal", () => {
  const { schematicId } = require("./register.js");
  const field = (s, l, t, w = 0.04) => ({ s, l, t, r: l + w, b: t + 0.015 });
  const labels = [
    field("Document Number", 0.67, 0.78, 0.1),
    field("C-420", 0.68, 0.8),
    field("Sheet", 0.81, 0.82),
  ];
  const count = [
    field("2", 0.86, 0.82, 0.01),
    field("of", 0.88, 0.82, 0.015),
    field("10", 0.91, 0.82),
  ];
  assert.equal(schematicId([...labels, ...count]), "C-420 / 2");
  assert.equal(schematicId([...labels, field("12 of 10", 0.86, 0.82)]), "");
  assert.equal(
    schematicId([...labels, ...count, field("D-320", 0.74, 0.8)]),
    "",
  );
  assert.equal(schematicId(labels.slice(1)), null);
});
test("overprinted text is read once but nearby copies are independent", () => {
  const page = { getViewport: () => ({ width: 200, height: 200, scale: 1 }) };
  const run = (x, str) => ({
    str,
    width: 20,
    transform: [12, 0, 0, -12, x, 30],
  });
  const { runs } = registerRuns(
    page,
    {
      items: [
        run(10, "R52"),
        run(10.02, "R52"),
        run(40, "R52"),
        run(10, "R51"),
      ],
    },
    { transform: (_, t) => t },
  );
  assert.deepEqual(
    runs.map((t) => t.s),
    ["R52", "R52", "R51"],
  );
});
test("scan alignment requires distributed ink, validates skew and leaves identical pairs alone", () => {
  const { scanAlignment } = require("./engine.js"),
    a = blank.slice(),
    b = blank.slice();
  const angle = (0.7 * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  for (let y = 50; y < h - 50; y++)
    for (let x = 60; x < w - 60; x++) {
      if (!((x % 39 <= 2 && y % 78 > 14) || (y % 47 <= 2 && x % 53 > 7)))
        continue;
      a[y * w + x] = 1;
      const u = Math.round((x - w / 2) * c - (y - h / 2) * s + w / 2 + 3),
        v = Math.round((y - h / 2) * c + (x - w / 2) * s + h / 2 - 2);
      b[v * w + u] = 1;
    }
  const page = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const m = scanAlignment(a, b, w, h, page);
  assert.ok(m && Math.abs(m.angle - 0.7) < 0.18, JSON.stringify(m));
  assert.ok(Math.abs(m.x - 3) < 0.5 && Math.abs(m.y + 2) < 0.5);
  assert.equal(scanAlignment(a, a, w, h, page), null);
  assert.equal(scanAlignment(blank, b, w, h, page), null);
});
test("scan correction preserves strong strokes, unsupported weak ink and sensitivity override", () => {
  const { reconcileScanEdges, scanPaperCut } = require("./engine.js");
  const paper = (v) => new Uint8Array(800).fill(v);
  assert.equal(scanPaperCut(paper(220), paper(219), 6), 175);
  assert.equal(scanPaperCut(paper(220), paper(245), 6), undefined);
  assert.equal(scanPaperCut(paper(220), paper(221), 8), undefined);
  const diff = {
    all: blank.slice(),
    oldOnly: blank.slice(),
    newOnly: blank.slice(),
  };
  const a = blank.slice().fill(255),
    b = blank.slice().fill(255);
  const i = w * 20 + 20;
  for (const k of [i, i + 10, i + 20]) {
    diff.all[k] = diff.oldOnly[k] = 1;
    a[k] = 204;
  }
  a[i + 10] = 60;
  b[i] = b[i + 10] = 221;
  assert.equal(reconcileScanEdges(diff, a, b, w, h, 8), 0);
  assert.equal(reconcileScanEdges(diff, a, b, w, h, 6), 1);
  assert.deepEqual(
    [diff.oldOnly[i], diff.all[i + 10], diff.all[i + 20]],
    [0, 1, 1],
  );
});

test("double-resolution evidence must support every candidate pixel on both scans", () => {
  const { corroboratedStroke } = require("./engine.js");
  const w = 20,
    h = 20,
    i = 8 * w + 8,
    j = 16 * w * 2 + 16;
  const a = new Uint8Array(4 * w * h).fill(255),
    b = a.slice();
  const diff = { all: new Uint8Array(w * h), oldOnly: new Uint8Array(w * h) };
  const box = { x: 8, y: 8, w: 3, h: 1, pixels: 1 };
  const check = (patch = {}) =>
    corroboratedStroke({ ...box, ...patch }, diff, w, h, a, b, 216);
  diff.all[i] = 1;
  a[j] = 80;
  assert.equal(check(), false);
  diff.oldOnly[i] = 1;
  assert.equal(check(), false);
  b[j + 1] = 180;
  assert.equal(check(), false);
  b[j + 1] = 95;
  assert.equal(check(), true);
  assert.equal(check({ drift: true }), false);
  assert.equal(check({ pixels: 129 }), false);
  assert.equal(check({ x: 12 }), false);
  diff.all[i + 2] = 1;
  b[j + 4] = 0;
  assert.equal(check(), false);
  diff.all[0] = 1;
  assert.equal(check({ x: 0, y: 0 }), false);
});

test("weak scan texture requires local contrast and rejects lost or added ink", () => {
  const { corroboratedStroke } = require("./engine.js");
  const w = 18,
    h = 18,
    i = 8 * w + 8,
    j = 16 * w * 2 + 16;
  const a = new Uint8Array(4 * w * h).fill(193),
    b = a.slice();
  const diff = { all: new Uint8Array(w * h), oldOnly: new Uint8Array(w * h) };
  diff.all[i] = 1;
  const box = { x: 8, y: 8, w: 1, h: 1, pixels: 1 };
  const matches = () => corroboratedStroke(box, diff, w, h, a, b, 180);
  a[j] = 181;
  assert.equal(matches(), false);
  b[j] = 179;
  assert.equal(matches(), true);
  b[j] = 145;
  assert.equal(matches(), false);
  b[j] = 179;
  b[j + 1] = 150;
  assert.equal(matches(), false);
  b.fill(185);
  b[j] = 173;
  assert.equal(matches(), false);
  diff.oldOnly[i] = 1;
  b.fill(193);
  b[j] = 179;
  assert.equal(matches(), true);
});

test("joint similarity fit recovers known scale and angle and resists local edits", () => {
  const { scanAlignment } = require("./engine.js");
  const w = 960,
    h = 720;
  const page = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  function make(zoom, angle, corner = false) {
    const mask = new Uint8Array(w * h);
    const t = (angle * Math.PI) / 180;
    const co = Math.cos(t) / zoom,
      si = Math.sin(t) / zoom;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const rx = x + 0.5 - w / 2 - (angle ? 3 : 0),
          ry = y + 0.5 - h / 2 + (angle ? 4 : 0);
        const u = Math.floor(rx * co + ry * si + w / 2),
          v = Math.floor(-rx * si + ry * co + h / 2);
        if (u < 30 || v < 30 || u >= w - 30 || v >= h - 30) continue;
        if (corner && (u >= w / 2 - 10 || v >= h / 2 - 10)) continue;
        if ((u % 47 < 4 && v % 103 > 20) || (v % 59 < 3 && u % 129 > 23))
          mask[y * w + x] = 1;
      }
    return mask;
  }
  const before = make(1, 0);
  const after = make(1.013, 0.73);
  for (let y = 296; y < 370; y++) after.fill(1, y * w + 60, y * w + 97);
  const m = scanAlignment(before, after, w, h, page);
  assert.ok(
    m?.scanScale && Math.abs(m.scanScale - 1.013) < 0.0015,
    JSON.stringify(m),
  );
  assert.ok(Math.abs(m.angle - 0.73) < 0.08);
  assert.ok(Math.abs(m.x - 3) < 0.5 && Math.abs(m.y + 4) < 0.5);
  const inverse = scanAlignment(after, before, w, h, page);
  assert.ok(Math.abs(inverse?.scanScale * m.scanScale - 1) < 0.0015);
  assert.ok(Math.abs(inverse.angle + m.angle) < 0.08);
  const isolated = scanAlignment(
    make(1, 0, true),
    make(1.015, 0.62, true),
    w,
    h,
    page,
  );
  assert.equal(isolated?.scanScale, undefined);
  const local = before.slice();
  for (let y = 0; y < h / 2; y++)
    local.set(after.subarray(y * w, y * w + w / 2), y * w);
  assert.equal(scanAlignment(before, local, w, h, page)?.scanScale, undefined);
  const excessive = scanAlignment(before, make(1.05, -0.63), w, h, page);
  assert.equal(excessive?.scanScale, undefined);
});

test("area evidence distinguishes a thickened stroke from a small translation", () => {
  const { recoverScanStrokes } = require("./engine.js");
  const w = 24,
    h = 24;
  const line = (left, right) => {
    const im = new Uint8Array(w * h).fill(245);
    for (let y = 3; y < h - 3; y++) im.fill(95, y * w + left, y * w + right);
    return im;
  };
  function check(a, b) {
    const diff = {
      all: new Uint8Array(w * h),
      oldOnly: new Uint8Array(w * h),
      newOnly: new Uint8Array(w * h),
    };
    const count = recoverScanStrokes(diff, a, b, w, h);
    return { count, diff };
  }
  const a = line(10, 12),
    b = line(9, 14);
  assert.equal(check(a, a).count, 0);
  assert.equal(check(a, line(11, 13)).count, 0);
  assert.equal(
    check(
      a,
      a.map((v) => v - 20),
    ).count,
    0,
  );
  const added = check(a, b),
    removed = check(b, a);
  assert.ok(added.count > 0);
  assert.equal(added.count, removed.count);
  assert.deepEqual(added.diff.newOnly, removed.diff.oldOnly);
  assert.equal(added.diff.oldOnly.some(Boolean), false);
  assert.equal(added.diff.strong[12 * w + 13], 1);
});

test("bounded affine correction handles anisotropic sampling, shear and a local edit", () => {
  const { scanAlignment } = require("./engine.js");
  const w = 980,
    h = 740;
  const page = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  function sheet(a, b, c, d) {
    const image = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = x - w / 2 + 0.5,
          dy = y - h / 2 + 0.5;
        const u = Math.floor((d * dx - c * dy) / (a * d - b * c) + w / 2);
        const v = Math.floor((a * dy - b * dx) / (a * d - b * c) + h / 2);
        if (u < 20 || v < 20 || u > w - 20 || v > h - 20) continue;
        if ((u % 49 < 3 && v % 80 > 18) || (v % 61 < 4 && u % 73 > 20))
          image[y * w + x] = 1;
      }
    return image;
  }
  const a = sheet(1, 0, 0, 1),
    b = sheet(1.01, 0.009, -0.004, 0.993);
  for (let y = 120; y < 143; y++) b.fill(1, y * w + 625, y * w + 669);
  const f = scanAlignment(a, b, w, h, page),
    r = scanAlignment(b, a, w, h, page);
  assert.ok(f?.scanAffine && r?.scanAffine, JSON.stringify({ f, r }));
  assert.ok(
    Math.abs(f.scanAffine.sx - 1.01) < 0.001 &&
      Math.abs(f.scanAffine.sy - 0.993) < 0.001,
  );
  assert.ok(Math.abs(f.scanAffine.skew - 0.285) < 0.08);
  for (const [x, y] of [
    [20, 20],
    [w - 20, 20],
    [20, h - 20],
    [w - 20, h - 20],
  ]) {
    const u = f.a * x + f.c * y + f.e,
      v = f.b * x + f.d * y + f.f;
    assert.ok(
      Math.hypot(r.a * u + r.c * v + r.e - x, r.b * u + r.d * v + r.f - y) <
        0.8,
    );
  }
  const local = a.slice();
  for (let y = 0; y < h / 2; y++)
    local.set(b.subarray(y * w, y * w + w / 2), y * w);
  for (const unsafe of [
    local,
    sheet(1.045, 0.009, -0.004, 0.99),
    sheet(1, 0.024, 0.01, 1),
  ])
    assert.ok(!scanAlignment(a, unsafe, w, h, page)?.scanAffine);
});
test("scan boundary warnings retain flags and do not reclassify interior edits", () => {
  const { markScanCoverage } = require("./engine.js");
  const diff = { all: new Uint8Array(40 * 40).fill(1) };
  const boxes = [2, 9].map((y) => ({
    x: 4,
    y,
    w: 10,
    h: 2,
    suggestion: "Removed ink",
  }));
  markScanCoverage(
    boxes,
    diff,
    40,
    { a: 1, b: 0, c: 0, d: 1, e: 0, f: -3, angle: 0.1 },
    40,
    40,
    40,
    40,
  );
  assert.equal(boxes[0].suggestion, "Scan coverage");
  assert.equal(boxes[1].suggestion, "Removed ink");
  assert.equal(boxes.length, 2);
});
