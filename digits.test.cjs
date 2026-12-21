const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs"),
  path = require("node:path");

async function check(work) {
  const b = await chromium.launch({
    executablePath: process.env.BROWSER,
    args: ["--disable-brave-extension"],
  });
  try {
    const p = await b.newPage({
      offline: true,
      viewport: { width: 1420, height: 930 },
    });
    p.setDefaultTimeout(90000);
    const errors = [];
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      pathToFileURL(process.env.BUILD || "Redline-Review.html").href,
    );
    await p.waitForSelector("#workspace:not([inert])");
    await work(p);
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
}
for (const fractional of [false, true]) {
  const file = fractional
    ? process.env.FRACTION_CROPS
    : process.env.DIGIT_CROPS;
  test(
    (fractional ? "fraction" : "numeric") +
      " crops are read without any text layer",
    { skip: !file },
    () =>
      check(async (p) => {
        const samples = JSON.parse(fs.readFileSync(file, "utf8"));
        let accepted = 0;
        for (const [sheet, number, box, data] of samples) {
          const result = await p.evaluate(
            async ([data, fractional]) => {
              const im = new Image();
              im.src =
                "data:image/" +
                (fractional ? "png" : "jpeg") +
                ";base64," +
                data;
              await im.decode();
              const canvas = document.createElement("canvas");
              canvas.width = im.width;
              canvas.height = im.height;
              const ctx = canvas.getContext("2d");
              ctx.drawImage(im, 0, 0);
              return dimensionReader.read(
                ctx.getImageData(0, 0, im.width, im.height),
              );
            },
            [data, fractional],
          );
          if (result) {
            assert.equal(result.text, number, sheet + " " + box);
            if (fractional) assert.equal(result.inches, true);
            accepted++;
          }
        }
        console.log(
          accepted,
          "numbers read,",
          samples.length - accepted,
          "declined",
        );
        assert.equal(samples.length, 18);
        assert.ok(accepted >= (fractional ? 18 : 15));
      }),
  );
}
test(
  "select a number on an image-only bridge detail",
  { skip: !process.env.WARP_PDFS },
  () =>
    check(async (p) => {
      for (const [side, name] of [
        ["A", "bridge2-25"],
        ["B", "bridge2edit-26"],
      ]) {
        await p.setInputFiles(
          "#file" + side,
          path.join(process.env.WARP_PDFS, name + ".pdf"),
        );
        await p.waitForSelector("#setup:not([inert])");
      }
      await p.click("#tab-compare");
      await p.click("#readDimension");
      await p.waitForSelector("#digitPane.overview");
      const view = p.locator("#digitView");
      let r = await view.boundingBox();
      await p.mouse.click(
        r.x + (r.width * 1946) / 3000,
        r.y + (r.height * 484) / 1942,
      );
      await p.waitForSelector("#digitPane:not(.overview)");
      r = await view.boundingBox();
      await p.mouse.move(
        r.x + (r.width * 513) / 1100,
        r.y + (r.height * 171) / 390,
      );
      await p.mouse.down();
      await p.mouse.move(
        r.x + (r.width * 587) / 1100,
        r.y + (r.height * 218) / 390,
        { steps: 5 },
      );
      await p.mouse.up();
      assert.match(await p.innerText("#digitReads"), /A 10″/);
      await p.click("#digitB");
      await p.waitForSelector("#digitPane.overview");
      await p.click("#closeModal");
      await p.waitForSelector("#workspace:not([inert])");
    }),
);
test("decimal, narrow stems and refusal on incomplete selections", () =>
  check(async (p) => {
    const numbers = await p.evaluate(() => {
      return [
        "0.52",
        "0.62",
        "17",
        "71",
        "1250",
        "",
        "1/4",
        "12.3.4",
        "1/0",
        "1/",
        "7/4",
        "1/4/2",
        "1\\4",
        "1 1/2",
        "3/8",
        "5/16",
      ].map((s) => {
        const c = document.createElement("canvas");
        c.width = 225;
        c.height = 66;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 225, 66);
        ctx.fillStyle = "black";
        ctx.font = "36px sans-serif";
        ctx.fillText(s, 12, 48);
        return (
          dimensionReader.read(ctx.getImageData(0, 0, 225, 66))?.text || null
        );
      });
    });
    assert.deepEqual(numbers, [
      "0.52",
      "0.62",
      "17",
      "71",
      "1250",
      null,
      "1/4",
      null,
      null,
      null,
      null,
      null,
      null,
      "1 1/2",
      "3/8",
      "5/16",
    ]);
  }));
test("stacked fractions and exact comparison", () =>
  check(async (p) => {
    const results = await p.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 130;
      c.height = 100;
      const ctx = c.getContext("2d");
      function read(n, d) {
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 130, 100);
        ctx.fillStyle = "black";
        ctx.font = "32px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(n, 66, 40);
        ctx.fillRect(44, 48, 44, 3);
        ctx.fillText(d, 66, 82);
        return (
          dimensionReader.read(ctx.getImageData(0, 0, 130, 100))?.text || null
        );
      }
      const eq = dimensionReader.equal;
      return [
        read("3", "8"),
        read("5", "16"),
        read("1", ""),
        read("1", "0"),
        eq("1 1/2", "1.500"),
        eq("1/4", "2/8"),
        eq("3/8", "0.38"),
        eq("1/3", "0.3333"),
      ];
    });
    assert.deepEqual(results, [
      "3/8",
      "5/16",
      null,
      null,
      true,
      true,
      false,
      false,
    ]);
  }));
test("load local JPEG and PNG and compare the drawn detail offline", () =>
  check(async (p) => {
    for (const side of ["A", "B"]) {
      const mimeType = side === "A" ? "image/jpeg" : "image/png";
      const url = await p.evaluate((type) => {
        const c = document.createElement("canvas");
        c.width = 1500;
        c.height = 1000;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 1500, 1000);
        ctx.strokeRect(55, 55, 1390, 890);
        ctx.font = "32px sans-serif";
        ctx.fillStyle = "black";
        for (let y = 130; y < 880; y += 120)
          ctx.fillText("Section " + y, 110, y);
        if (type === "image/png") ctx.fillText("1250", 720, 410);
        return c.toDataURL(type, 0.98);
      }, mimeType);
      const name = side + (side === "A" ? ".jpg" : ".png");
      await p.setInputFiles("#file" + side, {
        name,
        mimeType,
        buffer: Buffer.from(url.split(",")[1], "base64"),
      });
      await p.waitForSelector("#setup:not([inert])");
      assert.ok((await p.innerText("#info" + side)).includes(name + ".pdf"));
    }
    await p.click("#tab-compare");
    await p.click("#compare");
    await p.waitForSelector("#summary.show");
    assert.match(
      await p.innerText("#summary"),
      /1 (?:region|change|location)/i,
    );
  }));
