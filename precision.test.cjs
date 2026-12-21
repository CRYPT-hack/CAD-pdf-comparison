const { test } = require("node:test");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
const S = require("./precision.js");
const { pathToFileURL } = require("node:url");
test("finite intersections, midpoint, crop, blank area, radius", () => {
  const g = S.index(900, 720);
  g.add([-50, 180], [770, 180]);
  g.add([165, 18], [165, 222]);
  g.add([400, 190], [400, 265]);
  g.add([123, 777], [800, 777]);
  assert.equal(g.count, 3);
  assert.deepEqual(g.nearest([167, 182], 5).point, [165, 180]);
  assert.equal(g.nearest([167, 182], 5).kind, "Intersection");
  assert.equal(g.nearest([358, 180], 5).kind, "Midpoint");
  assert.equal(g.nearest([399, 188], 5).kind, "Endpoint");
  assert.equal(g.nearest([399, 181], 5), null);
  assert.equal(g.nearest([0, 180], 5), null);
  assert.equal(g.nearest([167, 182], 1), null);
  assert.equal(
    g.nearest([167, 182], 5, () => false),
    null,
  );
});
test("scale labels, split runs, conflicting scales, blocked instructions and paper units", () => {
  const read = (...lines) => S.printed(lines).ratio;
  assert.equal(read("SCALE 1 : 100 / A4"), 100);
  assert.equal(read('1/4" = 1\'-0"'), 48);
  assert.equal(read("⅛″ = 1′-0″"), 96);
  assert.equal(read("Escala 1/50"), 50);
  assert.equal(read("SCALE 1/4″ = 1′-0″"), 48);
  assert.equal(read("SCALE 1½″ = 1′-0″"), 8);
  assert.equal(read("SCALE 1/4″"), undefined);
  assert.equal(read("1:200", "1 : 200"), 200);
  for (const lines of [
    ["SCALE 1:50", "1:25"],
    ["1:200", "N.T.S."],
    ["Scale 1:20", "Do not scale drawing"],
    ["SCALE 1:50 · 1:100"],
    ["12:30", "03/11/2026"],
    ["1/50"],
    ["1:0"],
    ["Note 1:21"],
    ["SCALE  1:17:53 PM"],
    ["SCALE 1:20 / 1:50"],
    ["Scale 1:100.5"],
  ])
    assert.equal(read(...lines), undefined, lines.join());
  const items = ["SCALE ", "1", ":", "100"].map((str, i) => ({
    str,
    width: 8,
    transform: [10, 0, 0, 10, i * 8, 17],
  }));
  assert.equal(read(...S.runs(items)), 100);
  assert.equal(S.reference(S.printed(["1:100"]), 144, 2).length, 2540);
  assert.equal(S.reference(S.printed(['1/4" = 1\'-0"']), 144, 2).length, 4);
});
test(
  "printed scale workflow, pointer bypass and optional architectural fixtures",
  { skip: !process.env.BUILD },
  async () => {
    const browser = await require("playwright-core").chromium.launch({
      executablePath: process.env.BROWSER,
      args: ["--disable-brave-extension"],
    });
    const errors = [];
    try {
      const p = await browser.newPage({
        viewport: { width: 1536, height: 960 },
        offline: true,
      });
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("request", (r) => {
        if (/^https?:/.test(r.url())) errors.push(r.url());
      });
      p.on("dialog", (d) => d.accept());
      p.setDefaultTimeout(15000);
      const q = (id) => p.locator("#" + id),
        ink = p.locator("canvas.inkSurface");
      const load = async (name, text) => {
        await p.goto(pathToFileURL(process.env.BUILD).href);
        await p.waitForSelector("#workspace:not([inert])");
        if (text) {
          const data = await p.evaluate((labels) => {
            const d = new jspdf.jsPDF({
              unit: "pt",
              format: [800, 600],
              orientation: "landscape",
            });
            d.line(100, 100, 500, 100);
            d.line(220, 30, 220, 200);
            d.line(100, 200, 100, 440);
            d.line(300, 200, 300, 440);
            labels.forEach((s, i) => d.text(s, 110, 480 + i * 24));
            return d.output("datauristring").split(",")[1];
          }, text);
          name = {
            name: "fixture.pdf",
            mimeType: "application/pdf",
            buffer: Buffer.from(data, "base64"),
          };
        }
        await q("fileA").setInputFiles(name);
        await p.waitForSelector("#setup:not([inert])");
        await p.waitForSelector("#sources [data-side=A] img");
        await q("tab-markup").click();
        await ink.waitFor();
        await p.waitForFunction(
          () =>
            document.getElementById("snapStatus").textContent &&
            !document
              .getElementById("snapStatus")
              .textContent.includes("Reading"),
        );
      };
      await load(null, ["SCALE 1:100"]);
      assert.equal(await q("useScale").innerText(), "Use printed 1:100");
      await q("useScale").click();
      const rect = await ink.boundingBox();
      const hover = async (x, y) =>
        p.mouse.move(
          rect.x + (x * rect.width) / 800,
          rect.y + (y * rect.height) / 600,
        );
      await hover(222, 101);
      assert.match(await q("inkMode").innerText(), /Intersection/);
      await p.keyboard.down("Alt");
      await hover(221, 101);
      assert.doesNotMatch(await q("inkMode").innerText(), /Intersection/);
      await p.keyboard.up("Alt");
      await hover(102, 101);
      await p.mouse.down();
      await hover(498, 102);
      await p.mouse.up();
      assert.match(await q("inkRows").innerText(), /14,111\.1 mm/);
      await q("inkUndo").click();
      await q("inkUndo").click();
      assert.equal(await q("inkScale").innerText(), "Scale not set");
      for (const labels of [
        ["SCALE 1:100", "DETAIL SCALE 1:50"],
        ["SCALE 1:100", "DO NOT SCALE DRAWING"],
      ]) {
        await load(null, labels);
        assert.equal(await q("useScale").isVisible(), false);
      }
      await load(null, ['1/4" = 1\'-0"']);
      assert.equal(await q("useScale").innerText(), "Use printed 1:48");
      const folder = process.env.PRECISION_PLANS;
      if (folder) {
        const files = fs
          .readdirSync(folder)
          .filter((f) =>
            /^(plan-\w+|layout|grid|roof|joists|frame|section|facade)\.pdf$/.test(
              f,
            ),
          );
        assert.ok(files.length > 0);
        for (const f of files) {
          await load(path.join(folder, f));
          const status = await q("snapStatus").getAttribute("title");
          assert.ok(parseInt(status) > 0, f + ": " + status);
          await q("inkCalibrate").click();
          // Probe a grid of positions over each physical page, stopping at the first hit.
          const result = await ink.evaluate((canvas) => {
            const r = canvas.getBoundingClientRect(),
              mode = document.getElementById("inkMode");
            for (let y = 0.18; y < 0.88; y += 0.025)
              for (let x = 0.18; x < 0.88; x += 0.025) {
                canvas.dispatchEvent(
                  new PointerEvent("pointermove", {
                    clientX: r.left + r.width * x,
                    clientY: r.top + r.height * y,
                    isPrimary: true,
                  }),
                );
                if (mode.textContent.includes(" · ")) return mode.textContent;
              }
          });
          console.log(f, status, result, await q("scaleWarning").innerText());
          assert.ok(result, f);
          assert.equal(await q("useScale").isVisible(), false, f);
        }
      }
      if (process.env.PLAN_PDFS) {
        await load(path.join(process.env.PLAN_PDFS, "scan18-25.pdf"));
        assert.equal(await q("snapEnabled").isDisabled(), true);
        assert.equal(await q("useScale").isVisible(), false);
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  },
);
