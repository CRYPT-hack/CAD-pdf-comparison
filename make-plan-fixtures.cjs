// Run inside an empty fixture directory containing only the seven named source images.
const { chromium } = require("playwright-core"),
  fs = require("fs"),
  { pathToFileURL } = require("url");
// Optional second set. Use a fresh folder because filenames are shared.
const mixed = process.env.MIXED_SCANS === "1";
const fineMarks = mixed || process.env.FINE_MARKS === "1";
// Uniform size changes around the center of the page, independent of skew.
const zooms = {
  scan17: 1.009,
  scan5: 0.993,
  scan18: 1.012,
  scan7: 0.986,
  scan8: 1.005,
  casa: 0.99,
  house: 1.016,
};
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.BROWSER,
    args: ["--disable-brave-extension"],
  });
  try {
    const p = await b.newPage({ offline: true });
    await p.goto(
      pathToFileURL(process.env.BUILD || "Redline-Review.html").href,
    );
    await p.waitForSelector("#workspace:not([inert])");
    for (const [name, angle] of [
      ["scan17", 0.55],
      ["scan5", -0.35],
      ["scan18", 0.7],
      ["scan7", -0.48],
      ["scan8", 0.42],
      ["casa", 0.36],
      ["house", -0.55],
    ]) {
      const file = name + (name.startsWith("scan") ? ".jpg" : ".png");
      if (!fs.existsSync(file)) throw Error("Missing " + file);
      const src = fs.readFileSync(file);
      if (file.endsWith(".jpg") && src.readUInt16BE(src.length - 2) !== 0xffd9)
        throw Error("Incomplete " + file);
      for (const v of [0, 1, 2]) {
        const data = await p.evaluate(
          async ({ src, angle, v, fineMarks, zoom }) => {
            const img = new Image();
            img.src = src;
            await img.decode();
            const w = 2400,
              h = Math.round((w * img.height) / img.width);
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, w, h);
            ctx.translate(w / 2 + (v ? 7 : 0), h / 2 + (v ? -5 : 0));
            ctx.rotate(((v ? angle : 0) * Math.PI) / 180);
            if (v && zoom !== 1) ctx.scale(zoom, zoom);
            ctx.drawImage(img, -w * 0.47, -h * 0.47, w * 0.94, h * 0.94);
            if (v === 2 && fineMarks) {
              // The canvas origin was moved to the sheet center above.
              // A fine cross offset by (36,180) from the center becomes a
              // 19x19 symbol offset by (22.5,112.5) at Standard quality.
              ctx.fillStyle = "#666";
              ctx.fillRect(21, 178, 30, 4);
              ctx.fillRect(34, 165, 4, 30);
            } else if (v === 2) {
              ctx.fillStyle = "black";
              ctx.fillRect(w * 0.11, h * 0.1, 100, 9);
              ctx.fillRect(w * 0.11, h * 0.1, 9, 55);
            }
            const doc = new window.jspdf.jsPDF({
              unit: "pt",
              orientation: w > h ? "landscape" : "portrait",
              format: [w / 2, h / 2],
            });
            doc.addImage(
              canvas.toDataURL("image/jpeg", v ? 0.91 : 0.96),
              "JPEG",
              0,
              0,
              w / 2,
              h / 2,
            );
            return doc.output("datauristring").split(",")[1];
          },
          {
            fineMarks,
            zoom: mixed ? zooms[name] : 1,
            angle: fineMarks ? -angle * 1.17 : angle,
            v,
            src:
              "data:image/" +
              (file.endsWith("jpg") ? "jpeg" : "png") +
              ";base64," +
              src.toString("base64"),
          },
        );
        fs.writeFileSync(
          name + ["-25", "-26", "edit-26"][v] + ".pdf",
          Buffer.from(data, "base64"),
          { flag: "wx" },
        );
      }
      console.log(name, angle);
    }
  } finally {
    await b.close();
  }
})();
