// Optional. Use locally downloaded public examples only, never upload the PDFs.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const fs = require("node:fs");
const { parseBoq } = require("./boq.js");
const folder = process.env.FDOT_PDFS;
test(
  "FDOT public plans, FY 2024-25 to 2025-26",
  { skip: !folder },
  async () => {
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
      p.setDefaultTimeout(60000);
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("request", (r) => {
        if (/^https?:/.test(r.url())) errors.push(r.url());
      });
      p.on("dialog", (d) => {
        errors.push(d.message());
        return d.accept();
      });
      async function run(id, page, quality) {
        await p.goto(
          pathToFileURL(process.env.BUILD || "Redline-Review.html").href,
        );
        await p.waitForSelector("#workspace:not([inert])");
        for (const [key, year] of [
          ["A", 25],
          ["B", 26],
        ]) {
          await p.setInputFiles(
            "#file" + key,
            path.join(folder, id + "-" + year + ".pdf"),
          );
          await p.waitForSelector("#setup:not([inert])");
        }
        await p.click("#tab-compare");
        assert.match(
          await p.textContent("#mapSummary"),
          /Sheet ID.*0 A only.*0 B only/,
        );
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
        assert.ok(
          flags.every(
            (f) =>
              f["Previous ID"] === id + " / " + page &&
              f["Revised ID"] === f["Previous ID"] &&
              f.Decision === "Unreviewed",
          ),
        );
        console.log(id, page, quality, flags.length, "regions");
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
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  },
);
