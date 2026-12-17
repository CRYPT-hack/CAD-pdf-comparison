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
    await p.click("#next");
    assert.equal(await p.inputValue("#note"), "");
    await p.click("#previous");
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
      await p.click("#compare");
      await p.waitForSelector("#summary.show");
      console.log(
        await p.innerText("#summaryText"),
        await p.innerText("#infoA"),
        await p.innerText("#infoB"),
      );
      assert.ok((await p.innerText("#summaryText")).includes(expected));
    }
    console.log("Network", net, "Errors", err);
    assert.equal(net.length + err.length, 0);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message.slice(0, 700));
  process.exitCode = 1;
});
