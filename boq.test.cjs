const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseBoq, boqLines } = require("./boq.js");
const fs = require("node:fs"),
  { pathToFileURL } = require("node:url");
test("quoted CSV, BOM, CRLF and leading zeros", () => {
  const data = parseBoq('\uFEFFRef,Rate,Note\r\n001,"3,200","A, ""B""\nC"\r\n');
  assert.deepEqual(data.rows, [["001", "3,200", 'A, "B"\nC']]);
  assert.equal(boqLines(data, 0, 1)[0].priced, true);
});
test("reject broken or ambiguous imports", () => {
  for (const x of [
    'Ref,rate\nA,"1',
    "Ref,rate\nA,3,4",
    "Ref,ref\nA,1",
    "Ref,\nA,1",
    "Ref\nA",
    'Ref,rate\nA,1"',
  ])
    assert.throws(() => parseBoq(x));
});
test("duplicates blocked and uncertain prices stay pending", () => {
  const result = boqLines(
    parseBoq(
      "Ref,Rate,Status\nA,2,Priced\na,2,Priced\nB,0,Priced\nC,=1+1,Priced\nD,1,Pending\nE,,Priced\n,1,Priced",
    ),
    0,
    1,
  );
  assert.deepEqual(
    result.map((x) => !!x.problem),
    [true, true, false, false, false, false, true],
  );
  assert.ok(result.slice(2, 6).every((x) => !x.priced));
});
test("E-204 pricing pass with the network off", async () => {
  const { chromium } = require("playwright-core");
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER,
    args: ["--disable-brave-extension"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 1280, height: 820 },
    });
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => d.accept());
    await p.goto(
      pathToFileURL(process.env.BUILD || "Redline-Review.html").href,
    );
    await p.waitForSelector("#workspace:not([inert])");
    for (const id of ["A", "B"]) {
      await p.setInputFiles(
        "#file" + id,
        "examples/E-204/E-204-" + id + ".pdf",
      );
      await p.waitForSelector("#setup:not([inert])");
    }
    await p.click("#tab-compare");
    await p.click("#compare");
    await p.waitForSelector("#review:visible");
    assert.ok(await p.isDisabled("#openBoq"));
    assert.match(
      await p.innerText("#summaryText"),
      /2 TAGS ADDED \/ 2 REMOVED/,
    );
    assert.equal(await p.locator("#flagList button").count(), 3);
    for (const i of [0, 1]) {
      await p.locator("#flagList button").nth(i).click();
      assert.equal(await p.innerText("#suggestion"), "Tag changed");
      assert.equal(
        await p.innerText("#evidence"),
        "L1 → L2 · near " + (i ? "206.4" : "201.1"),
      );
      assert.equal(await p.inputValue("#decision"), "Unreviewed");
      await p.selectOption("#reviewType", "Substitution");
      await p.selectOption("#decision", "Confirmed");
      await p.fill("#issueRef", "LT-01");
      await p.click("#tab-estimate");
      await p.click("#openBoq");
      if (!i) {
        await p.setInputFiles("#boqFile", "examples/E-204/E-204-BOQ.csv");
        await p.waitForSelector("#boqRows tr");
        assert.equal(await p.locator("#boqRows tr").count(), 3);
        if (process.env.PREVIEW)
          await p.screenshot({ path: process.env.PREVIEW });
        await p.fill("#boqSearch", "201.1");
      } else {
        await p.check("#boqMissing");
        assert.equal(await p.locator("#boqRows button").count(), 1);
        assert.match(await p.innerText("#boqRows"), /206\.4/);
      }
      assert.equal(await p.locator("#boqRows tr").count(), 1);
      await p
        .getByRole("button", { name: i ? "Link as pending" : "Link as priced" })
        .click();
      assert.equal(
        await p.inputValue("#estimateLine"),
        "Lighting / " + (24 + i),
      );
      assert.equal(await p.inputValue("#impact"), i ? "Pending" : "Priced");
    }
    await p.locator("#flagList button").nth(2).click();
    assert.equal(await p.innerText("#suggestion"), "Revision changed");
    assert.equal(await p.innerText("#evidence"), "A → B");
    assert.equal(await p.inputValue("#reviewType"), "");
    await p.selectOption("#decision", "Noise");
    await p.click("#nextPrice");
    assert.equal(await p.inputValue("#estimateLine"), "Lighting / 25");
    assert.equal(await p.innerText("#gaps"), "1 pricing gap");
    await p.click("#tab-export");
    const [csv] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#exportCsv"),
    ]);
    const report = fs.readFileSync(await csv.path(), "utf8");
    assert.match(report, /"Tag changed","L1 → L2 · near 206.4","Substitution"/);
    await p.click("#showCounts");
    const counts = JSON.parse(await p.innerText("#countsPreview"));
    assert.equal(counts.confirmedPricingGaps, 1);
    assert.ok(Object.values(counts).every(Number.isSafeInteger));
    await p.click("#closeCounts");
    await p.click("#tab-project");
    const [f] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#saveSession"),
    ]);
    const saved = fs.readFileSync(await f.path(), "utf8");
    assert.match(saved, /Lighting \/ 25/);
    assert.doesNotMatch(
      saved,
      /E-204-BOQ|suspension|pendant|Meeting 206|52800/i,
    );
    await p.click("#tab-estimate");
    await p.click("#openBoq");
    await p.click("#boqClear");
    assert.ok(await p.isHidden("#boqData"));
    assert.equal(await p.locator("#boqRows tr").count(), 0);
    assert.equal(await p.inputValue("#estimateLine"), "Lighting / 25");
    await p.setInputFiles("#boqFile", {
      name: "test.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("ID,Cost\nX,10\nx,20"),
    });
    await p.selectOption("#boqRef", "0");
    await p.selectOption("#boqRate", "1");
    assert.match(await p.innerText("#boqRows"), /Duplicate/);
    assert.equal(await p.locator("#boqRows button").count(), 0);
    await p.click("#boqClose");
    await p.click("#tab-compare");
    await p.click("#compare");
    await p.waitForSelector("#review:visible");
    assert.equal(await p.locator("#boqRows tr").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
