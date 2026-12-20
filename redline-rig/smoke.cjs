const { chromium } = require("playwright-core");
(async () => {
  require("fs").mkdirSync("qa", { recursive: true });
  const errors = [];
  let b = await chromium.launch({
    executablePath: process.env.BROWSER,
    args: [
      "--disable-brave-extension",
      "--enable-unsafe-swiftshader",
      "--no-first-run",
    ],
  });
  try {
    let p = await b.newPage({
      viewport:
        process.argv[2] === "mobile"
          ? { width: 390, height: 844 }
          : process.argv[2] === "motion"
            ? { width: 920, height: 670 }
            : { width: 1366, height: 850 },
      reducedMotion: process.argv[2] === "motion" ? "no-preference" : "reduce",
    });
    console.log(
      await p.evaluate(
        () => !!document.createElement("canvas").getContext("webgl2"),
      ),
    );
    if (!process.argv[2]) return;
    p.setDefaultTimeout(30000);
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 750));
    });
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(process.env.RIG_URL || "http://localhost:5173/");
    await p.waitForSelector(".intro");
    await p.evaluate(() => document.fonts.ready);
    const shot = async (n) =>
      p.screenshot({
        path:
          "qa/rig-" +
          (process.argv[2] === "all" ? "" : process.argv[2]) +
          n +
          ".png",
      });
    await shot("home");
    if (process.argv[2] === "home") return;
    await p.click(".intro button");
    await p.waitForSelector("[data-state=rig]");
    await p.waitForTimeout(850);
    await shot("tour");
    if (process.argv[2] === "motion") {
      await p.mouse.move(380, 300);
      await p.mouse.wheel(0, 160);
      await p.waitForTimeout(1500);
      await p.click(".rail button:nth-child(4)");
      await p.waitForFunction(
        () => document.querySelector(".zone h2").textContent.includes("Living"),
        null,
        { timeout: 50000 },
      );
      await p.waitForTimeout(3000);
      await p.click(".detail");
      await p.locator(".switch").click();
      await p.waitForTimeout(1300);
      await shot("drawer");
      await p.locator(".drawer").waitFor();
      console.log(
        "Drawer in CAD",
        await p.innerText(".drawer h2"),
        await p.getAttribute(".switch", "aria-pressed"),
      );
      await p.keyboard.press("r");
      await p.waitForTimeout(1100);
      console.log(
        "Drawer in 3D",
        await p.innerText(".drawer h2"),
        await p.getAttribute(".switch", "aria-pressed"),
      );
      await p.keyboard.press("Escape");
      await p.click(".audio");
      await p.click(".exit");
      await p.waitForSelector(".intro");
      console.log("Returned home");
      return;
    }
    await p.click(".pin");
    await p.keyboard.press("r");
    await p.waitForTimeout(700);
    await shot("cad");
    await p.keyboard.press("Escape");
    for (let i = 1; i < 5; i++) {
      await p.keyboard.press("ArrowDown");
      await p.waitForTimeout(600);
      await p.locator(".pin").waitFor();
      await shot(i);
    }
    await p.getByText("Finish Inspection").click();
    await p.waitForSelector("[data-state=goodbye]");
    await shot("end");
    await p.click(".letter");
    await p
      .locator(".note")
      .getByText(/5 of 5/)
      .waitFor();
    await p.click(".stampButton");
    await shot("stamp");
    await p.getByText("Re-enter Rig").click();
    await p.waitForSelector("[data-state=rig]");
    console.log("Replay OK");
  } finally {
    await b.close();
    require("node:assert/strict").deepEqual(errors, []);
  }
})();
