const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER,
    headless: true,
    args: [
      "--disable-brave-extension",
      "--no-first-run",
      "--no-default-browser-check",
    ],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 1320, height: 900 },
      offline: true,
    });
    p.setDefaultTimeout(30000);
    let net = [],
      err = [];
    p.on("request", (r) => {
      if (/^http/.test(r.url())) net.push(r.url());
    });
    p.on("pageerror", (e) => {
      console.error(e.message.slice(0, 300));
      err.push(e.message.slice(0, 80));
    });
    p.on("console", (m) => console.log(m.type(), m.text().slice(0, 220)));
    p.on("dialog", async (d) => {
      console.log(d.message());
      await d.accept();
    });
    await p.goto(pathToFileURL(process.argv[2] || "Redline-Review.html").href);
    await p.waitForSelector("#workspace:not([inert])");
    await p.click("#startSample");
    await p.waitForSelector("#review");
    console.log(await p.innerText("#summary"), await p.innerText("#counter"));
    assert.match(await p.innerText("#counter"), /1 of 3/);
    await p.selectOption("#decision", "Confirmed");
    await p.fill("#note", '=10+20, "hello" <script>');
    assert.equal(await p.isVisible("#projects"), false);
    await p.selectOption("#impact", "Priced");
    assert.match(await p.innerText("#pricingStatus"), /missing/);
    await p.click("#showCounts");
    const preview = await p.innerText("#countsPreview");
    const [countsFile] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#downloadCounts"),
    ]);
    assert.equal(countsFile.suggestedFilename(), "review-counts.json");
    const countsText = require("node:fs").readFileSync(
      await countsFile.path(),
      "utf8",
    );
    assert.equal(countsText, preview);
    const counts = JSON.parse(countsText);
    assert.equal(counts.unreviewed, 2);
    assert.equal(counts.confirmed, 1);
    assert.equal(counts.confirmedPricingGaps, 1);
    assert.ok(Object.values(counts).every(Number.isSafeInteger));
    assert.doesNotMatch(countsText, /hello|A-101|\.pdf/i);
    await p.click("#closeCounts");
    await p.click("#nextOpen");
    assert.equal(await p.inputValue("#note"), "");
    await p.click("#nextPrice");
    await p.fill("#estimateLine", "Lighting / 24");
    await p.click("#showCounts");
    const redacted = await p.innerText("#countsPreview");
    assert.doesNotMatch(redacted, /Lighting/);
    assert.equal(JSON.parse(redacted).confirmedPricingGaps, 0);
    await p.click("#closeCounts");
    assert.equal(await p.inputValue("#decision"), "Confirmed");
    for (const [button, file] of [
      ["exportCsv", "review.csv"],
      ["exportPdf", "drawing.pdf"],
    ]) {
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        p.click("#" + button),
      ]);
      const data = require("node:fs").readFileSync(await download.path());
      if (file.endsWith(".csv")) {
        assert.match(data.toString(), /Confirmed/);
        assert.ok(data.toString().includes('"Priced","Lighting / 24","No"'));
        assert.ok(data.toString().includes("'=10+20"));
      } else assert.equal(data.subarray(0, 4).toString(), "%PDF");
    }
    await p.evaluate(
      () => (window.print = () => (document.body.dataset.ready = "ok")),
    );
    await p.click("#report");
    await p.waitForSelector("body[data-ready=ok]");
    assert.match(await p.locator("#paper").textContent(), /Confirmed/);
    assert.equal(await p.locator("#paper script").count(), 0);
    const report = await p.pdf({ format: "A4" });
    assert.equal(report.subarray(0, 4).toString(), "%PDF");
    await p.fill("#pages", "1-9999999999");
    await p.click("#compare");
    assert.equal(await p.isEnabled("#compare"), true);
    assert.equal(await p.inputValue("#decision"), "Confirmed");
    await p.fill("#pages", "1");
    await p.click("[data-align=auto]");
    await p.click("#compare");
    await p.waitForSelector("#review");
    assert.match(await p.innerText("#counter"), /1 of 3/);
    for (const [a, b, expected] of [
      [1, 1, "0 REGIONS"],
      [1, 2, "1 ADDED"],
      [2, 1, "1 REMOVED"],
    ]) {
      for (const [key, n] of [
        ["A", a],
        ["B", b],
      ]) {
        await p.evaluate(
          ([key, n]) => {
            const pdf = new window.jspdf.jsPDF();
            pdf.rect(15, 20, 10, 30);
            if (n === 2) {
              pdf.addPage();
              pdf.circle(42, 52, 15);
            }
            const file = new File(
              [pdf.output("arraybuffer")],
              key + n + ".pdf",
              { type: "application/pdf" },
            );
            const dt = new DataTransfer();
            dt.items.add(file);
            const input = document.getElementById("file" + key);
            input.files = dt.files;
            input.dispatchEvent(new Event("change"));
          },
          [key, n],
        );
        await p.waitForSelector("#setup:not([inert])");
      }
      if (await p.isVisible("#checkedMap")) await p.check("#checkedMap");
      await p.click("#compare");
      await p.waitForSelector("#summary.show");
      console.log(
        await p.innerText("#summaryText"),
        await p.innerText("#infoA"),
        await p.innerText("#infoB"),
      );
      assert.ok((await p.innerText("#summaryText")).includes(expected));
    }
    // A sheet moved between revisions and an extra page was inserted first.
    for (const [key, ids] of [
      ["A", ["A-101", "E-201"]],
      ["B", ["S-301", "E-201", "A-101"]],
    ]) {
      await p.evaluate(
        ([key, ids]) => {
          const doc = new window.jspdf.jsPDF();
          ids.forEach((id, i) => {
            if (i) doc.addPage();
            doc.text(id, 150, 270);
            doc.rect(15, 20, id === "E-201" ? 25 : 50, 20);
          });
          const dt = new DataTransfer();
          dt.items.add(
            new File([doc.output("arraybuffer")], key + ".pdf", {
              type: "application/pdf",
            }),
          );
          const el = document.getElementById("file" + key);
          el.files = dt.files;
          el.dispatchEvent(new Event("change"));
        },
        [key, ids],
      );
      await p.waitForSelector("#setup:not([inert])");
    }
    assert.match(
      await p.innerText("#mapSummary"),
      /2 paired · 1 moved · 0 A only · 1 B only/,
    );
    const first = p.getByLabel("Match A1 to revised page");
    assert.equal(await first.inputValue(), "3");
    await first.selectOption("2");
    assert.equal(
      await p.getByLabel("Match A2 to revised page").inputValue(),
      "3",
    );
    await p.click("#byId");
    await p.click("#compare");
    assert.equal(await p.isVisible("#summary"), false);
    await p.check("#checkedMap");
    await p.click("#compare");
    await p.waitForSelector("#summary.show");
    assert.match(
      await p.innerText("#summaryText"),
      /0 REGIONS ON MATCHED SHEETS.*1 ADDED/,
    );
    const [csv] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#exportCsv"),
    ]);
    const allRows = require("node:fs")
      .readFileSync(await csv.path(), "utf8")
      .split("\r\n");
    assert.equal(allRows.length, 4);
    assert.ok(allRows[1].includes('"1","A-101","3","A-101","same"'));
    assert.ok(allRows[3].includes('"1","S-301","added"'));
    assert.equal(new Set(allRows.map((r) => r.split('","').length)).size, 1);
    await p.click("#demo");
    await p.waitForSelector("#review:not([inert])");
    assert.match(await p.innerText("#counter"), /A-101.*1 of 3/);
    await p.fill("#issueRef", "R01");
    await p.fill("#note", "First");
    await p.click("#next");
    await p.fill("#issueRef", "r01");
    await p.fill("#note", "Second");
    assert.equal(await p.innerText("#issues"), "Issue CSV (1)");
    const [grouped] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#issues"),
    ]);
    assert.match(
      require("node:fs").readFileSync(await grouped.path(), "utf8"),
      /"R01","1 \| 2","Unreviewed","First \| Second"/,
    );

    const [saved] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#saveSession"),
    ]);
    const original = require("node:fs").readFileSync(await saved.path());
    const wrong = JSON.parse(original.toString());
    wrong.key = "other";
    await p.fill("#note", "Keep this until a valid file arrives");
    await p.setInputFiles("#savedFile", {
      name: "other.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(wrong)),
    });
    await p.getByText(/Checkpoint mismatch/).waitFor();
    assert.equal(
      await p.inputValue("#note"),
      "Keep this until a valid file arrives",
    );
    await p.click("#demo");
    await p.waitForSelector("#review:not([inert])");
    assert.equal(await p.inputValue("#note"), "");
    await p.setInputFiles("#savedFile", {
      name: "correct.json",
      mimeType: "application/json",
      buffer: original,
    });
    await p.getByText(/Restored 3 region records/).waitFor();
    assert.equal(await p.inputValue("#note"), "First");
    await p.click("#next");
    assert.equal(await p.inputValue("#note"), "Second");
    await p.fill("#note", "<script>test</script>");
    await p.evaluate(() => delete document.body.dataset.ready);
    await p.click("#issuePrint");
    await p.waitForSelector("body[data-ready=ok]");
    assert.equal(await p.locator("#paper .evidence img").count(), 2);
    assert.match(
      await p.locator("#paper").textContent(),
      /1 issues?\s+\/\s+2 of 3 flags included/,
    );
    assert.equal(await p.locator("#paper script").count(), 0);
    assert.match(await p.locator("#paper").textContent(), /<script>test/);

    await p.click("#openRegister");
    await p.click("#regExample");
    await p.waitForSelector("#regOut:not([hidden])");
    assert.equal(await p.innerText("#regCount"), "6 pages · 3 flagged");
    await p.check("#regFilter");
    assert.equal(await p.locator("#regGrid tbody tr:visible").count(), 3);
    assert.equal(await p.inputValue('[aria-label="Row 5 Revision"]'), "");
    const download = async (id) => {
      const [d] = await Promise.all([
        p.waitForEvent("download"),
        p.click("#" + id),
      ]);
      return require("node:fs").readFileSync(await d.path());
    };
    const xlsx = await download("regExcel");
    assert.equal(xlsx.subarray(0, 2).toString(), "PK");
    await p.fill('[aria-label="Row 5 Revision"]', "=1+2");
    assert.equal(await p.innerText("#regCount"), "6 pages · 2 flagged");
    const edits = (await download("regCsv")).toString();
    assert.match(edits, /"'=1\+2","MX-24","Revision"/);
    assert.equal(edits.split("\r\n").length, 7);
    const example = await download("regSource");
    await p.setInputFiles(
      "#regFiles",
      ["First.pdf", "Second.pdf"].map((name) => ({
        name,
        mimeType: "application/pdf",
        buffer: example,
      })),
    );
    await p.waitForSelector("#regWork:not([inert]) #regView canvas");
    await p
      .locator("#regStage")
      .evaluate((e) => (e.scrollTop = e.scrollHeight));
    const rect = await p.locator("#regView canvas").boundingBox();
    await p.mouse.move(
      rect.x + (rect.width * 15) / 297,
      rect.y + (rect.height * 175) / 210,
    );
    await p.mouse.down();
    await p.mouse.move(
      rect.x + (rect.width * 71) / 297,
      rect.y + (rect.height * 190) / 210,
      { steps: 5 },
    );
    await p.mouse.up();
    await p.click("#regRun");
    await p.waitForSelector("#regOut:not([hidden])");
    assert.equal(await p.innerText("#regCount"), "12 pages · 12 flagged");
    assert.equal(
      await p.inputValue('[aria-label="Row 12 Drawing no."]'),
      "BR-106",
    );
    await p.click("#regUse");
    await p.waitForSelector("#regWork:not([inert]) #regView canvas");
    await p
      .locator("#regStage")
      .evaluate((e) => (e.scrollTop = e.scrollHeight));
    const d = await p.locator("#regView canvas").boundingBox();
    await p.mouse.move(d.x + d.width * 0.04, d.y + d.height * 0.84);
    await p.mouse.down();
    await p.mouse.move(d.x + d.width * 0.55, d.y + d.height * 0.93, {
      steps: 4,
    });
    await p.mouse.up();
    await p.click("#regRun");
    await p.waitForSelector("#regOut:not([hidden])");
    for (const i of [1, 2])
      await p.fill('[aria-label="Row ' + i + ' Drawing no."]', "WS-01");
    await p.click("#regApply");
    assert.equal(await p.isVisible("#register"), false);
    assert.match(await p.innerText("#mapSummary"), /1 paired/);
    assert.match(await p.locator("#mapping").textContent(), /WS-01/);
    console.log("Network", net, "Errors", err);
    assert.equal(net.length + err.length, 0);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message.slice(0, 700));
  process.exitCode = 1;
});
