const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
test("navigate and inspect a local drawing without changing comparison data", async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER,
    args: ["--disable-brave-extension"],
  });
  try {
    const page = await browser.newPage({
      offline: true,
      viewport: { width: 1366, height: 768 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    page.on("dialog", (d) => d.accept());
    page.setDefaultTimeout(12000);
    await page.goto(
      pathToFileURL(process.env.BUILD || "Redline-Review.html").href,
    );
    const el = (id) => page.locator("#" + id),
      click = (id) => el(id).click();
    await page.waitForSelector("#previewList [data-side=B] img");
    const separator = page.getByRole("separator", { name: "Thumbnails width" });
    const width = await el("sources").evaluate((el) => el.offsetWidth);
    await separator.press("ArrowRight");
    assert.equal(
      await el("sources").evaluate((el) => el.offsetWidth),
      width + 12,
    );
    await separator.press("Enter");
    assert.equal(await el("sources").evaluate((el) => el.offsetWidth), width);
    await click("sheetNext");
    assert.equal(await el("sheetPos").innerText(), "Revision B");
    await click("sheetPrev");
    await click("fitWide");
    assert.ok(parseInt(await el("percent").innerText()) > 100);
    await click("plus");
    await click("stripPan");
    const bounds = await el("results").boundingBox();
    await page.mouse.move(bounds.x + 440, bounds.y + 325);
    const before = await el("results").evaluate((e) => e.scrollTop);
    await page.mouse.down();
    await page.mouse.move(bounds.x + 430, bounds.y + 245, { steps: 4 });
    await page.mouse.up();
    assert.ok((await el("results").evaluate((e) => e.scrollTop)) > before);
    await page.keyboard.press("v");
    await page.keyboard.press("0");
    assert.equal(await el("percent").innerText(), "100%");
    await click("helpButton");
    await page.keyboard.press("Escape");
    await click("startSample");
    await page.waitForSelector("#review:not([inert])");
    await click("queueTool");
    assert.equal(await page.locator("#queueRows tr").count(), 3);
    await page.locator("#queueRows tr").nth(1).click();
    assert.match(await el("counter").innerText(), /2 of 3/);
    await page.fill("#note", "<b>Check door</b>");
    await page.selectOption("#decision", "Confirmed");
    await page.selectOption("#queueFilter", "Confirmed");
    assert.equal(await page.locator("#queueRows tr").count(), 1);
    assert.equal(
      await page.locator("#queueRows td:last-child").innerText(),
      "<b>Check door</b>",
    );
    await click("hideInspector");
    assert.ok(!(await el("review").isVisible()));
    await click("reopenInspector");
    assert.ok(await el("review").isVisible());
    await page.keyboard.press("ArrowRight");
    assert.match(await el("counter").innerText(), /3 of 3/);
    await page.keyboard.press("l");
    assert.ok(!(await el("queueTable").isVisible()));
    await page.keyboard.press("Control+F1");
    assert.ok(!(await el("ribbon").isVisible()));
    await page.keyboard.press("Control+F1");
    await click("tab-project");
    const buf = await page.evaluate(() => {
      const doc = new window.jspdf.jsPDF();
      doc.text("Example", 50, 50);
      return doc.output("datauristring").split(",")[1];
    });
    await page.setInputFiles("#fileA", {
      name: "personal.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(buf, "base64"),
    });
    await page.waitForSelector("#setup:not([inert])");
    assert.ok(await el("compare").isDisabled());
    assert.ok(
      !(await el("previewList")
        .innerText()
        .then((t) => t.includes("Workshop"))),
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
