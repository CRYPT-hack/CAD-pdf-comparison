// Optional. Use locally downloaded public examples only, never upload the PDFs.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const fs = require("node:fs");
const { parseBoq } = require("./boq.js");
async function checkFiles(folder, verify) {
  const { chromium } = require("playwright-core");
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER,
    args: ["--disable-brave-extension"],
  });
  const errors = [];
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 1440, height: 940 },
    });
    p.setDefaultTimeout(180000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    p.on("dialog", (d) => {
      errors.push(d.message());
      return d.accept();
    });
    async function run(
      previous,
      page,
      quality,
      revised,
      mapping = /Sheet ID.*0 A only.*0 B only/,
    ) {
      await p.goto(
        pathToFileURL(process.env.BUILD || "Redline-Review.html").href,
      );
      await p.waitForSelector("#workspace:not([inert])");
      for (const [key, file] of [
        ["A", previous],
        ["B", revised],
      ]) {
        await p.setInputFiles(
          "#file" + key,
          path.join(
            folder,
            /\.(?:jpe?g|png)$/i.test(file) ? file : file + ".pdf",
          ),
        );
        await p.waitForSelector("#setup:not([inert])");
      }
      await p.click("#tab-compare");
      assert.match(await p.textContent("#mapSummary"), mapping);
      await p.fill("#pages", String(page));
      await p.click("[data-quality=" + quality + "]");
      await p.click("#compare");
      await p.waitForSelector("#summary.show");
      await p.click("#tab-export");
      const [csv] = await Promise.all([
        p.waitForEvent("download"),
        p.click("#exportCsv"),
      ]);
      const { headers, rows } = parseBoq(
        fs.readFileSync(await csv.path(), "utf8"),
      );
      const flags = rows.map((row) =>
        Object.fromEntries(headers.map((key, i) => [key, row[i]])),
      );
      assert.ok(flags.length > 0);
      assert.ok(
        flags.every(
          (f) => f["Sheet status"] === "same" || f.Decision === "Unreviewed",
        ),
      );
      console.log(
        previous,
        revised,
        page,
        quality,
        flags.filter((f) => f.Region).length,
        "regions",
      );
      return flags;
    }
    await verify(run);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
test(
  "FDOT public plans, FY 2024-25 to 2025-26",
  { skip: !process.env.FDOT_PDFS },
  () =>
    checkFiles(process.env.FDOT_PDFS, async (compare) => {
      async function run(id, page, quality) {
        const flags = await compare(id + "-25", page, quality, id + "-26");
        assert.ok(
          flags.every(
            (f) =>
              f["Previous ID"] === id + " / " + page &&
              f["Revised ID"] === f["Previous ID"] &&
              f.Decision === "Unreviewed",
          ),
        );
        return flags;
      }
      for (const [quality, scale] of [
        ["standard", 0.5],
        ["high", 1],
      ]) {
        const flags = await run("415-001", 1, quality);
        if (quality === "high")
          assert.ok(
            flags.some(
              (f) =>
                f["Suggested change"] === "Label shifted" &&
                f.Evidence.startsWith("B ·"),
            ),
          );
        for (const [x, y] of [
          [1208, 417],
          [1403, 422],
        ]) {
          const matching = flags.filter(
            (f) =>
              Math.abs(+f["X px"] + +f["Width px"] / 2 - x * scale) <= 9 &&
              Math.abs(+f["Y px"] + +f["Height px"] / 2 - y * scale) <= 9 &&
              f["Suggested change"] === "Removed ink",
          );
          assert.equal(matching.length, 1);
          if (quality === "standard")
            assert.match(matching[0].Evidence, /2× detail check/);
        }
      }
      for (const [page, quality] of [
        [1, "standard"],
        [2, "standard"],
        [3, "standard"],
        [1, "high"],
      ]) {
        const flags = await run("520-001", page, quality);
        assert.deepEqual(flags.map((f) => f["Suggested change"]).sort(), [
          "Issue year",
          "Plot date",
          "Plot time",
        ]);
        assert.ok(flags.every((f) => !f["Added tags"] && !f["Removed tags"]));
      }
      for (const [id, page, kind, evidence] of [
        ["521-610", 1, "Specification changed", "Added ASTM D8444"],
        ["521-002", 2, "Dimension qualifier", `10'-9" → 10'-9" Min.`],
      ]) {
        const flags = await run(id, page, "high");
        assert.ok(
          flags.some(
            (f) =>
              f["Suggested change"] === kind && f.Evidence.includes(evidence),
          ),
          JSON.stringify(flags.map((f) => [f["Suggested change"], f.Evidence])),
        );
        assert.ok(flags.every((f) => !f["Added tags"] && !f["Removed tags"]));
      }
    }),
);
test(
  "BeagleBone rotation control and revisions, Olimex component changes",
  { skip: !process.env.SCHEMATIC_PDFS },
  () =>
    checkFiles(process.env.SCHEMATIC_PDFS, async (run) => {
      const mapping = /Sheet ID.*11 paired.*0 A only.*0 B only/;
      const same = await run(
        "bbb-26",
        "1-11",
        "standard",
        "rotate-26",
        mapping,
      );
      assert.equal(same.length, 11);
      same.forEach((f, i) => {
        assert.equal(f["Previous ID"], "450-5500-001 / " + (i + 1));
        assert.equal(f["Previous ID"], f["Revised ID"]);
        assert.equal(f["Sheet status"], "same");
        assert.ok(!f.Region && !f["Added tags"] && !f["Removed tags"]);
      });
      const changed = await run(
        "bbb-25",
        "1-11",
        "standard",
        "bbb-26",
        mapping,
      );
      assert.ok(
        changed.some(
          (f) =>
            f["Previous ID"] === "450-5500-001 / 8" &&
            f.Evidence.includes("MEM_MNAND_2GB → MEM_MNAND_4GB"),
        ),
      );
      const footer = changed.filter((f) => f["Previous page"] === "2");
      assert.deepEqual(footer.map((f) => f["Suggested change"]).sort(), [
        "Footer date",
        "Revision changed",
      ]);
      assert.ok(footer.every((f) => !f["Added tags"] && !f["Removed tags"]));
      for (const revised of ["ev-26", "ev2-26"]) {
        const rows = await run(
          "ev-25",
          1,
          "high",
          revised,
          /Page order.*1 paired/,
        );
        const values = rows.filter(
          (f) =>
            f["Suggested change"] === "Component value changed" &&
            f.Evidence.includes("R52 · 220k/R0603 → 100k/R0603"),
        );
        assert.equal(values.length, 1);
        assert.ok(Math.abs(+values[0]["Y px"] - 1396) < 10);
        const parts = rows.filter(
          (f) =>
            f["Suggested change"] === "Part number changed" &&
            f.Evidence.includes("VDA2710NTA(SOT-23) → HX7027(SOT-23)"),
        );
        assert.equal(parts.length, 1);
        if (revised === "ev-26")
          assert.ok(
            rows.some(
              (f) =>
                f["Suggested change"] === "Revision changed" &&
                f.Evidence === "Rev: K → Rev: K1",
            ),
          );
      }
    }),
);

test(
  "FDOT structural sheets and scan controls",
  { skip: !process.env.PLAN_PDFS },
  () =>
    checkFiles(process.env.PLAN_PDFS, async (run) => {
      for (const id of ["455-112", "455-114"]) {
        for (const quality of ["standard", "high"]) {
          const rows = await run(id + "-25", 2, quality, id + "-26");
          const notes = rows
            .filter((r) => r["Suggested change"] === "Diameter callout changed")
            .map((r) => r.Evidence)
            .join(" ");
          assert.match(notes, /0\.6″ → 0\.62″/);
          assert.match(notes, /verify old glyph in crop → 0\.52″/);
          assert.doesNotMatch(notes, /ƀ/);
        }
      }
      const bridge = await run("460-475-25", "1-4", "standard", "460-475-26");
      const notes = bridge.filter(
        (r) =>
          r["Suggested change"] === "Note added" &&
          r.Evidence.includes(
            "Adhesive Anchor Option shown, Screw Anchor Option similar",
          ),
      );
      assert.deepEqual(
        [1, 2, 3, 4].map(
          (i) => notes.filter((n) => Number(n["Previous page"]) === i).length,
        ),
        [1, 2, 2, 2],
      );
      // Expected test mark bounding box in Standard pixels. Count a localized
      // detection only if its intersection over union with the mark is at least .30.
      let total = 0,
        hits = 0;
      for (const [name, y] of [
        ["scan7", 765],
        ["scan8", 607],
        ["casa", 488],
        ["house", 636],
        ["scan5", 1188],
        ["scan17", 654],
        ["scan18", 336],
      ]) {
        const compare = async (suffix) =>
          (
            await run(
              name + "-25",
              1,
              "standard",
              name + suffix + "-26",
              /Page order.*1 paired/,
            )
          ).filter((f) => f.Region);
        const noise = await compare("");
        const marked = await compare("edit");
        total += noise.length;
        const local = (r) => {
          if (!["Added ink", "Mixed ink"].includes(r["Suggested change"]))
            return false;
          const x0 = +r["X px"],
            y0 = +r["Y px"],
            w = +r["Width px"],
            h = +r["Height px"];
          const a =
            Math.max(0, Math.min(x0 + w, 977) - Math.max(915, x0)) *
            Math.max(0, Math.min(y0 + h, y + 34) - Math.max(y, y0));
          return a / (w * h + 62 * 34 - a) >= 0.3;
        };
        if (marked.some(local) && !noise.some(local)) hits++;
      }
      console.log(
        "Scan controls",
        total,
        "false regions and",
        hits,
        "of 7 localized additions",
      );
      assert.ok(total <= 6);
      assert.equal(hits, 7);
    }),
);

for (const [nameOfTest, folder, mixed] of [
  ["Fine scan marks in both directions", process.env.FINE_PDFS, false],
  ["Mixed rotation and scale in both directions", process.env.MIXED_PDFS, true],
]) {
  test(nameOfTest, { skip: !folder }, () =>
    checkFiles(folder, async (run) => {
      let noiseCount = 0,
        hits = 0;
      // The fixture places the cross relative to the center. For reverse
      // comparisons the marked image is the reference, so include its offset.
      for (const [name, height, angle, resize] of [
        ["scan17", 1745, 0.55, 1.009],
        ["scan5", 3168, -0.35, 0.993],
        ["scan18", 897, 0.7, 1.012],
        ["scan7", 2040, -0.48, 0.986],
        ["scan8", 1619, 0.42, 1.005],
        ["house", 1697, -0.55, 1.016],
        ["casa", 1301, 0.36, 0.99],
      ]) {
        const check = async (a, b) => {
          const result = await run(
            name + a,
            1,
            "standard",
            name + b,
            /Page order.*1 paired/,
          );
          if (mixed) {
            const settings = result[0].Settings;
            assert.match(settings, /UNIFORM RESCALE · CHECK DIMENSIONS/);
            const actual = Number(settings.match(/([0-9.]+)% SCALE/)[1]) / 100;
            assert.ok(
              Math.abs(actual - (a === "-25" ? resize : 1 / resize)) < 0.001,
              name + " scale mismatch",
            );
          }
          return result.filter((f) => f.Region);
        };
        const noise = await check("-25", "-26");
        noiseCount += noise.length;
        for (const reverse of [false, true]) {
          const angleRad = reverse ? (-1.17 * angle * Math.PI) / 180 : 0;
          const sin = Math.sin(angleRad),
            cos = Math.cos(angleRad);
          const factor = mixed && reverse ? resize : 1;
          const cx =
            (1200 + (reverse ? 7 : 0) + factor * (36 * cos - 180 * sin)) *
            0.625;
          const cy =
            (height / 2 - (reverse ? 5 : 0) + factor * (36 * sin + 180 * cos)) *
            0.625;
          const near = (r) => {
            const x = +r["X px"],
              y = +r["Y px"],
              w = +r["Width px"],
              h = +r["Height px"];
            return (
              w <= 40 &&
              h <= 40 &&
              Math.abs(x + w / 2 - cx) <= 10 &&
              Math.abs(y + h / 2 - cy) <= 10
            );
          };
          const rows = reverse
            ? await check("edit-26", "-25")
            : await check("-25", "edit-26");
          const expected = reverse ? "Removed ink" : "Added ink";
          if (
            !noise.some(near) &&
            rows.some((r) => near(r) && r["Suggested change"] === expected)
          )
            hits++;
        }
      }
      console.log(
        mixed ? "Mixed scan marks" : "Fine marks",
        noiseCount,
        "false regions and",
        hits,
        "of 14 directional hits",
      );
      assert.ok(noiseCount <= (mixed ? 5 : 8));
      assert.equal(hits, 14);
    }),
  );
}

// Coordinates in a 1500 px reference rendering. One target per changed
// block, not one per digit. A sheet-sized drift warning cannot qualify.
const distortionTargets = [
  [
    "546-001-2",
    1.009,
    0.993,
    [
      [850, 239],
      [746, 396],
      [746, 603],
    ],
  ],
  [
    "415-001-1",
    0.995,
    1.008,
    [
      [604, 209],
      [701, 211],
    ],
  ],
  ["455-112-2", 0.992, 1.006, [[668, 525]]],
  ["455-114-2", 0.997, 1.009, [[690, 528]]],
  ["455-118-2", 1.008, 0.997, [[666, 542]]],
  ["455-124-2", 1.006, 0.993, [[674, 526]]],
  ["455-130-2", 0.994, 1.007, [[120, 773]]],
  ["521-002-2", 1.003, 0.992, [[324, 578]]],
  ["460-475-1", 1.012, 1.001, [[466, 364, 485, 55]]],
  ["521-610-1", 0.989, 1.004, [[261, 546, 650, 48]]],
];
async function verifyDistorted(run) {
  let warnings = 0,
    hits = 0;
  for (const [sheet, sx, sy, targets] of distortionTargets) {
    const id = "d" + sheet;
    const compare = async (suffix) => {
      const rows = await run(
        id + "-25",
        1,
        "standard",
        id + suffix,
        /Page order.*1 paired/,
      );
      const settings = rows[0].Settings;
      assert.match(settings, /AFFINE SCAN.*SHEAR.*CHECK DIMENSIONS/);
      const values = settings.match(/X ([\d.]+)% · Y ([\d.]+)%/);
      assert.ok(
        Math.abs(+values[1] / 100 - sx) < 0.001 &&
          Math.abs(+values[2] / 100 - sy) < 0.001,
        sheet + " scale mismatch",
      );
      return rows.filter((r) => r.Region);
    };
    const control = await compare("-26");
    for (const row of control) {
      assert.equal(row["Suggested change"], "Scan coverage", sheet);
      assert.ok(+row["Y px"] < 12 && row["Check alignment"] === "Yes");
    }
    warnings += control.length;
    const actual = await compare("edit-26");
    for (const [x, y, width = 170, height = 45] of targets) {
      const matches = (r) =>
        r["Check alignment"] !== "Yes" &&
        +r["Width px"] <= width &&
        +r["Height px"] <= height &&
        +r["X px"] - 3 <= x &&
        +r["X px"] + +r["Width px"] + 3 >= x &&
        +r["Y px"] - 3 <= y &&
        +r["Y px"] + +r["Height px"] + 3 >= y;
      assert.ok(
        !control.some(matches) && actual.some(matches),
        sheet + " missed " + [x, y],
      );
      hits++;
    }
  }
  console.log(
    warnings,
    "edge warnings and",
    hits,
    "localized revision targets",
  );
  assert.ok(warnings <= 7);
}
test(
  "Distorted professional sheets retain real revision targets",
  { skip: !process.env.DISTORTION_PDFS },
  () => checkFiles(process.env.DISTORTION_PDFS, verifyDistorted),
);

async function verifyCallouts(run) {
  for (const quality of ["standard", "high"]) {
    const rows = await run("546-001-25", 2, quality, "546-001-26");
    const ranges = rows.filter(
      (r) => r["Suggested change"] === "Dimension range",
    );
    assert.equal(ranges.length, 3);
    assert.ok(
      ranges.every(
        (r) =>
          r.Evidence.includes("1/4″") &&
          r.Evidence.includes("verify unreadable") &&
          !r.Evidence.includes("ƀ"),
      ),
    );
  }
  for (const index of ["455-118", "455-124", "455-130"]) {
    const rows = await run(index + "-25", 2, "standard", index + "-26");
    const evidence = rows
      .filter((r) => r["Suggested change"] === "Diameter callout changed")
      .map((r) => r.Evidence)
      .join(" ");
    assert.match(evidence, /0\.52″/);
    assert.match(evidence, /0\.62″/);
  }
}
test(
  "Printed range and diameter callouts on additional FDOT sheets",
  { skip: !process.env.CALLOUT_PDFS },
  () => checkFiles(process.env.CALLOUT_PDFS, verifyCallouts),
);

for (const [folder, strong] of [
  [process.env.WARP_PDFS, false],
  [process.env.BEND_PDFS, true],
])
  test(
    (strong ? "Strong cylindrical bow" : "Perspective and bowed pages") +
      " retain both documented notes per bridge detail sheet",
    { skip: !folder },
    () =>
      checkFiles(folder, async (run) => {
        const notes = {
          bridge2: [
            [452, 493],
            [1116, 508],
          ],
          bridge3: [
            [342, 433],
            [978, 432],
          ],
          bridge4: [
            [406, 417],
            [1100, 417],
          ],
        };
        for (const [name, kind] of [
          ["bridge2", "PERSPECTIVE"],
          ["bridge3", "PAGE BOW"],
          ["bridge4", "PERSPECTIVE + PAGE BOW"],
          ["curb", "PERSPECTIVE"],
          ["barrier", "PAGE BOW"],
          ["wall", "PERSPECTIVE + PAGE BOW"],
          ["board", "PERSPECTIVE"],
          ["logic", "PAGE BOW"],
          ["cpu", "PERSPECTIVE + PAGE BOW"],
        ]) {
          for (const edited of [false, true]) {
            const rows = await run(
              name + "-25",
              1,
              "standard",
              name + (edited ? "edit-26" : "-26"),
              /Page order.*1 paired/,
            );
            assert.ok(
              rows[0].Settings.includes(
                (strong ? "STRONG PAGE BOW" : kind) + " · CHECK DIMENSIONS",
              ),
              name,
            );
            if (!edited)
              assert.ok(
                rows.every((row) => !row.Region),
                name + " control",
              );
            else
              for (const [x, y] of notes[name] || []) {
                assert.ok(
                  rows.some(
                    (r) =>
                      r["Check alignment"] !== "Yes" &&
                      +r["Width px"] < 560 &&
                      +r["Height px"] < 75 &&
                      +r["X px"] <= x &&
                      +r["Y px"] <= y &&
                      +r["X px"] + +r["Width px"] >= x &&
                      +r["Y px"] + +r["Height px"] >= y,
                  ),
                  name + " " + [x, y],
                );
              }
          }
        }
      }),
  );
test(
  "Selectable PDF versus a simulated cropped JPEG keeps the edge warning and both notes",
  { skip: !process.env.BEND_PDFS },
  () =>
    checkFiles(process.env.BEND_PDFS, async (run) => {
      for (const year of [25, 26]) {
        const rows = await run(
          "original-2",
          1,
          "standard",
          "mixed-" + year + ".jpg",
          /Page order.*1 paired/,
        );
        assert.ok(rows[0].Settings.includes("STRONG PAGE BOW"));
        assert.ok(
          rows.some(
            (r) => r["Suggested change"] === "Scan coverage" && +r["Y px"] < 15,
          ),
        );
        if (year === 25) assert.equal(rows.length, 1);
        else
          for (const [x, y] of [
            [440, 490],
            [1116, 508],
          ]) {
            assert.ok(
              rows.some(
                (r) =>
                  r["Check alignment"] !== "Yes" &&
                  +r["Width px"] < 560 &&
                  +r["Height px"] < 75 &&
                  +r["X px"] <= x &&
                  +r["X px"] + +r["Width px"] >= x &&
                  +r["Y px"] <= y &&
                  +r["Y px"] + +r["Height px"] >= y,
              ),
            );
          }
      }
    }),
);
