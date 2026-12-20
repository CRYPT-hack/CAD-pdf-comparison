const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
test("offline PDF review against known changes at three detail levels and reversed order", async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER,
    args: ["--disable-brave-extension"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 1430, height: 960 },
    });
    p.setDefaultTimeout(30000);
    const errors = [];
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => {
      errors.push(d.message());
      return d.accept();
    });
    async function start() {
      await p.goto(
        pathToFileURL(process.env.BUILD || "Redline-Review.html").href,
      );
      await p.waitForSelector("#workspace:not([inert])");
    }
    async function check(detail) {
      await p.click("#tab-compare");
      await p.click("[data-quality=" + detail + "]");
      await p.click("#compare");
      await p.waitForSelector("#summary.show");
      const out = [];
      const flags = p.locator("#flagList button");
      for (let i = 0; i < (await flags.count()); i++) {
        await flags.nth(i).click();
        assert.equal(await p.inputValue("#decision"), "Unreviewed");
        out.push([
          await p.innerText("#suggestion"),
          await p.innerText("#evidence"),
        ]);
      }
      return out.sort((a, b) => a[1].localeCompare(b[1]));
    }
    for (const [detail, pair] of [
      ["standard", "AB"],
      ["high", "AB"],
      ["ultra", "AB"],
      ["high", "BA"],
      ["high", "AA"],
    ]) {
      await start();
      for (const [index, id] of ["A", "B"].entries()) {
        await p.setInputFiles(
          "#file" + id,
          "examples/E-204/E-204-" + pair[index] + ".pdf",
        );
        await p.waitForSelector("#setup:not([inert])");
      }
      const actual = await check(detail);
      const direction = pair === "AB" ? "L1 → L2" : "L2 → L1";
      const expected =
        pair === "AA"
          ? []
          : [
              ["Revision changed", pair[0] + " → " + pair[1]],
              ["Tag changed", direction + " · near 201.1"],
              ["Tag changed", direction + " · near 206.4"],
            ];
      assert.deepEqual(
        actual,
        expected,
        detail + " " + pair + " " + JSON.stringify(actual),
      );
      console.log(detail, pair, actual.length, "locations matched");
    }
    for (const detail of ["standard", "high"]) {
      await start();
      for (const id of ["A", "B"]) {
        await p.setInputFiles(
          "#file" + id,
          "examples/E-201/E-201-P0" + (id === "A" ? 1 : 2) + ".pdf",
        );
        await p.waitForSelector("#setup:not([inert])");
      }
      const items = await check(detail);
      const count = (name, text) =>
        items.filter(
          ([kind, evidence]) => kind === name && evidence.startsWith(text),
        ).length;
      assert.equal(count("Possible move", "D1 "), 1);
      assert.equal(count("Value changed", "3600 → 4200"), 1);
      assert.equal(count("Tag changed", "L1 → L2"), 2);
      assert.equal(count("Tag added", "L1 "), 2);
      assert.equal(count("Tag removed", "L1 "), 1);
      console.log(
        "E-201",
        detail,
        "matched the expected label and value changes across",
        items.length,
        "regions",
      );
    }
    await start();
    for (const id of ["A", "B"]) {
      await p.evaluate((id) => {
        const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
        doc.rect(5, 5, 200, 287);
        doc.text("M-105", 10, 15);
        for (let x = 10; x < 200; x += 20)
          for (let y = 30; y < 280; y += 30) doc.circle(x, y, 2);
        doc.setFontSize(7);
        doc.text(id === "A" ? "1200" : "1250", 70, 110);
        const dt = new DataTransfer();
        dt.items.add(
          new File([doc.output("arraybuffer")], id + ".pdf", {
            type: "application/pdf",
          }),
        );
        const input = document.querySelector("#file" + id);
        input.files = dt.files;
        input.dispatchEvent(new Event("change"));
      }, id);
      await p.waitForSelector("#setup:not([inert])");
    }
    const value = await check("standard");
    console.log("small value", value);
    assert.equal(value.length, 1);
    assert.equal(value[0][0], "Value changed");
    assert.match(value[0][1], /1200 → 1250/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
