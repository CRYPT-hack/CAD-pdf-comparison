const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path"),
  fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const T = require("./markup.js");
test("sheet scale, paths, concave polygons, validation and self-intersection", () => {
  const s = {
    points: [
      [0, 0],
      [30, 40],
    ],
    length: 10,
    unit: "ft",
  };
  const path = {
    points: [
      [0, 0],
      [30, 40],
      [30, 90],
    ],
    type: "Path",
    color: T.colors[0],
    weight: 2,
    text: "",
  };
  assert.equal(T.value(path, s), 20);
  const a = {
    points: [
      [0, 0],
      [50, 0],
      [50, 50],
      [25, 25],
      [0, 50],
    ],
    type: "Area",
  };
  assert.ok(T.simple(a.points));
  assert.ok(Math.abs(T.value(a, s) - 75) < 1e-8);
  assert.equal(T.value(a, null), null);
  assert.equal(
    T.simple([
      [0, 0],
      [40, 30],
      [10, 50],
      [30, 0],
    ]),
    false,
  );
  const l = { marks: [path], w: 100, h: 100, scale: s };
  assert.deepEqual(T.checked(l, 100, 100), l);
  for (const bad of [
    null,
    { ...s, length: -1 },
    { ...s, unit: "kg" },
    {
      ...s,
      points: [
        [1, 1],
        [1, 1],
      ],
    },
  ])
    assert.throws(() => T.checked({ ...l, scale: bad }, 100, 100));
  assert.throws(() => T.checked(l, 99, 100));
});
test(
  "local sheet and comparison markup round trip",
  { skip: !process.env.BUILD || !process.env.PLAN_PDFS },
  async () => {
    const { chromium } = require("playwright-core");
    const browser = await chromium.launch({
      executablePath: process.env.BROWSER,
      args: ["--disable-brave-extension"],
    });
    try {
      const p = await browser.newPage({
        viewport: { width: 1536, height: 960 },
        offline: true,
      });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("request", (r) => {
        if (/^https?:/.test(r.url())) errors.push(r.url());
      });
      p.on("dialog", (d) => {
        if (!["confirm", "beforeunload"].includes(d.type()))
          errors.push(d.type() + d.message());
        d.accept();
      });
      p.setDefaultTimeout(18000);
      const click = (id) => p.click("#" + id),
        ink = p.locator("canvas.inkSurface");
      const capture = async (name) => {
        if (process.env.MARK_OUTPUT)
          await p.screenshot({
            path: path.join(process.env.MARK_OUTPUT, name + ".png"),
          });
      };
      const load = async (name) => {
        await p.goto(pathToFileURL(process.env.BUILD).href);
        await p.waitForSelector("#workspace:not([inert])");
        if (name) {
          await p.setInputFiles(
            "#fileA",
            path.join(process.env.PLAN_PDFS, name + ".pdf"),
          );
          await p.waitForSelector("#setup:not([inert])");
          await p.waitForSelector("#sources [data-side=A] img");
        } else {
          await click("demo");
          await p.waitForSelector("#summary.show");
        }
        await click("tab-markup");
        await ink.waitFor({ state: "visible" });
        await p.waitForFunction(
          () => document.querySelector(".inkSurface")?.clientWidth > 100,
        );
      };
      const move = async ([x, y]) => {
        const r = await ink.boundingBox();
        await p.mouse.move(
          r.x + (x * r.width) / 1100,
          r.y +
            (y * r.height) /
              (await ink.evaluate((c) => (1100 * c.height) / c.width)),
          { steps: 4 },
        );
      };
      const drag = async (a, b) => {
        await move(a);
        await p.mouse.down();
        await move(b);
        await p.mouse.up();
      };
      const tap = async (pt) => {
        await move(pt);
        await p.mouse.down();
        await p.mouse.up();
      };
      const calibration = async (a, b, n) => {
        await click("inkCalibrate");
        await drag(a, b);
        await p.fill("#scaleValue", String(n));
        await p.selectOption("#scaleUnit", "ft");
        await p.click("#scaleForm [type=submit]");
        await p.waitForSelector("#scaleBox", { state: "hidden" });
      };
      const download = async (id, file) => {
        const [d] = await Promise.all([p.waitForEvent("download"), click(id)]);
        if (process.env.MARK_OUTPUT)
          await d.saveAs(path.join(process.env.MARK_OUTPUT, file));
        return fs.readFileSync(await d.path());
      };
      await load("house");
      await p.waitForSelector("#snapEnabled:enabled");
      assert.equal(await p.isVisible("#useScale"), false);
      await p.uncheck("#snapEnabled");
      await calibration([88, 627], [689, 627], 50);
      await drag([785, 179], [785, 552]);
      const manual = parseFloat(
        (await p.innerText("#inkRows")).split("\n").at(-1),
      );
      console.log("Snapping off", manual);
      await click("inkUndo");
      await click("inkUndo");
      await p.check("#snapEnabled");
      await calibration([88, 627], [689, 627], 50);
      await p.click('[aria-label="Blue"]');
      await drag([785, 179], [785, 552]);
      const length = await p.innerText("#inkRows");
      console.log("House", length);
      assert.ok(
        Math.abs(parseFloat(length.split("\n").at(-1)) - 31) <
          Math.abs(manual - 31),
      );
      assert.ok(Math.abs(parseFloat(length.split("\n").at(-1)) - 31) < 0.01);
      await click("inkArea");
      await p.click('[aria-label="Green"]');
      for (const v of [
        [88, 179],
        [689, 179],
        [689, 552],
        [88, 552],
      ])
        await tap(v);
      await p.keyboard.press("Enter");
      const area = await p.innerText("#inkRows");
      console.log(area);
      assert.ok(
        Math.abs(parseFloat(area.split("\n").at(-1).replace(",", "")) - 1550) <
          1,
      );
      await click("inkPath");
      for (const v of [
        [88, 179],
        [689, 179],
        [689, 552],
      ])
        await tap(v);
      await click("inkDone");
      assert.ok(
        Math.abs(
          parseFloat((await p.innerText("#inkRows")).split("\n").at(-1)) - 81,
        ) < 0.3,
      );
      await click("inkUndo");
      await click("stripCloud");
      await p.click('[aria-label="Red"]');
      await drag([351, 179], [470, 240]);
      await click("inkNote");
      await drag([468, 219], [590, 89]);
      await p.fill("#inkText", "Check vent clearance");
      await p.keyboard.press("Enter");
      await click("inkCount");
      await tap([108, 334]);
      await tap([343, 334]);
      assert.match(await p.innerText("#markTotal"), /2 counted/);
      await click("inkSelect");
      await capture("house-review");
      await click("plus");
      await click("fitPage");
      assert.ok((await p.innerText("#inkRows")).includes(length));
      const csv = await download("inkCSV", "house.csv");
      assert.match(csv.toString(), /Check vent clearance/);
      await download("inkPDF", "house-review.pdf");
      const housePdf = await download("editablePdf", "house-editable.pdf");
      assert.equal(housePdf.subarray(0, 5).toString(), "%PDF-");
      const layerData = await download("saveLayer", "house-layer.json");
      async function restorePdf(bytes, expected) {
        await click("inkUndo");
        await p.setInputFiles("#layerFile", {
          name: "restore.pdf",
          mimeType: "application/pdf",
          buffer: bytes,
        });
        await p.waitForFunction(() =>
          /^Layer (loaded|error)/.test(
            document.querySelector("#inkHint").textContent,
          ),
        );
        assert.match(await p.innerText("#inkHint"), /^Layer loaded/);
        assert.equal(await p.locator("#inkRows button").count(), expected);
      }
      await restorePdf(housePdf, 6);
      assert.ok((await p.innerText("#inkRows")).includes(length));
      assert.ok(
        (await p.innerText("#inkRows")).includes("Check vent clearance"),
      );
      await click("inkUndo");
      assert.equal(await p.locator("#inkRows button").count(), 5);
      await p.setInputFiles("#layerFile", {
        name: "restore.json",
        mimeType: "application/json",
        buffer: layerData,
      });
      await p.waitForFunction(() =>
        document
          .querySelector("#inkHint")
          .textContent.startsWith("Layer loaded"),
      );
      assert.equal(await p.locator("#inkRows button").count(), 6);
      await click("inkSelect");
      await p.locator("#inkRows button").first().click();
      await drag([785, 552], [785, 420]);
      assert.ok(!(await p.innerText("#inkRows")).includes(length));
      await click("inkUndo");
      assert.ok((await p.innerText("#inkRows")).includes(length));
      await click("inkPen");
      await drag([471, 279], [510, 470]);
      await click("inkDelete");
      assert.equal(await p.locator("#inkRows button").count(), 6);
      await load("casa-25");
      await p.setInputFiles("#layerFile", {
        name: "restore.json",
        mimeType: "application/json",
        buffer: layerData,
      });
      await p.waitForFunction(() =>
        document
          .querySelector("#inkHint")
          .textContent.startsWith("Layer error"),
      );
      assert.equal(await p.locator("#inkRows button").count(), 0);
      await click("inkHighlight");
      await drag([262, 497], [458, 525]);
      await click("inkCloud");
      await drag([818, 291], [893, 367]);
      await click("inkArrow");
      await drag([715, 244], [826, 303]);
      await click("inkNote");
      await drag([882, 347], [663, 377]);
      await p.fill("#inkText", "Check pipe routing");
      await p.keyboard.press("Enter");
      await click("inkSelect");
      await capture("casa-review");
      await download("inkPDF", "casa-review.pdf");
      const casaPdf = await download("editablePdf", "casa-editable.pdf");
      assert.equal(casaPdf.subarray(0, 5).toString(), "%PDF-");
      await restorePdf(casaPdf, 4);
      await load(null);
      await calibration([130, 70], [870, 70], 40);
      await drag([130, 300], [500, 300]);
      await click("inkBox");
      await drag([200, 200], [300, 300]);
      await click("inkUndo");
      await click("inkRedo");
      await click("inkSelect");
      const workshopPdf = await download(
        "editablePdf",
        "workshop-editable.pdf",
      );
      await restorePdf(workshopPdf, 2);
      await click("tab-project");
      const data = await download("saveSession", "workshop.json");
      assert.equal(JSON.parse(data).markups[0].marks.length, 2);
      await click("tab-markup");
      await click("inkUndo");
      await click("tab-project");
      await p.setInputFiles("#savedFile", {
        name: "check.json",
        mimeType: "application/json",
        buffer: data,
      });
      await p.waitForFunction(() =>
        document
          .querySelector("#sessionStatus")
          .textContent.startsWith("Restored"),
      );
      await click("tab-markup");
      assert.equal(await p.locator("#inkRows button").count(), 2);
      await click("tab-review");
      await p.click('[data-view="split"]');
      await ink.waitFor();
      assert.equal(
        await p.locator(".split figure:last-child canvas").count(),
        1,
      );
      await click("tab-export");
      await download("exportPdf", "workshop.pdf");
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  },
);
