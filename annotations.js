// One normalized page. The PDF form preserves the source drawing's paths and text,
// while the new annotations live in their own page-level annotation array.
async function editableSheet({ g, layer, review, label }) {
  const P = window.PDFLib;
  if (!P) throw Error("Open the offline build for editable export.");
  const doc = await P.PDFDocument.create(),
    ctx = doc.context;
  const factor = g.factor || 1,
    W = review ? layer.w / factor : g.base?.width,
    H = review ? layer.h / factor : g.base?.height;
  if (!(W > 0 && H > 0)) throw Error("Original page unavailable.");
  const page = doc.addPage([W, H]);
  if (!review) {
    const src = await P.PDFDocument.load(await g.file.arrayBuffer(), {
      updateMetadata: false,
    });
    const source = src.getPage(0);
    // Only the visible drawing resources are needed. Exclude page actions,
    // attachments, forms and the old comment array before copying objects.
    const whitelist = new Set([
      "/Type",
      "/Parent",
      "/Resources",
      "/MediaBox",
      "/CropBox",
      "/Contents",
      "/Rotate",
    ]);
    for (const k of source.node.keys())
      if (!whitelist.has(k.toString())) source.node.delete(k);
    const [left, bottom, right, top] = g.base.viewBox;
    const form = await doc.embedPage(
      source,
      { left, bottom, right, top },
      [1, 0, 0, 1, 0, 0],
    );
    const [a, b, c, d, e, f] = g.base.transform;
    page.pushOperators(
      P.pushGraphicsState(),
      P.concatTransformationMatrix(a, -b, c, -d, e, H - f),
      P.drawObject(page.node.newXObject("Sheet", form.ref)),
      P.popGraphicsState(),
    );
  } else {
    const bg = await (g.img.src.startsWith("data:image/png")
      ? doc.embedPng(g.img.src)
      : doc.embedJpg(g.img.src));
    page.drawImage(bg, { x: 0, y: 0, width: W, height: H });
  }
  page.node.set(
    P.PDFName.of("ReadlineLayer"),
    P.PDFHexString.fromText(
      JSON.stringify({
        version: 1,
        source: await sheetDigest(g.img.src),
        w: layer.w,
        h: layer.h,
        scale: layer.scale,
        factor,
      }),
    ),
  );
  const font = await doc.embedFont(P.StandardFonts.HelveticaBold);
  const str = P.PDFHexString.fromText;
  const n = (x) => String(+x.toFixed(5));
  const xy = (q) => q.map(n).join(" ");
  const unit = Math.max(W, H) / 1050;
  let count = 0;
  for (const [i, m] of layer.marks.entries()) {
    const t = m.type,
      ps = m.points.map(([x, y]) => [x / factor, H - y / factor]),
      [a, b = a] = ps;
    const title = t === "Count" ? "#" + ++count : label(m, layer.scale);
    const note =
      [m.text, title !== m.text ? title : ""].filter(Boolean).join(" · ") || t;
    const color = m.color
      .match(/[a-f0-9]{2}/gi)
      .map((v) => parseInt(v, 16) / 255);
    const rgb = xy(color),
      weight = m.weight * unit;
    const x = Math.min(...ps.map((q) => q[0])),
      y = Math.min(...ps.map((q) => q[1]));
    const width = Math.max(...ps.map((q) => q[0])) - x,
      height = Math.max(...ps.map((q) => q[1])) - y;
    let rect = [x, y, x + width, y + height];
    const spec = {
      Type: "Annot",
      T: str("Readline Review"),
      Subj: str(t),
      Contents: str(note),
      NM: str("readline-" + i),
      F: 4,
      C: color,
      BS: { W: weight, S: "S" },
      P: page.ref,
    };
    spec.ReadlineWeight = m.weight;
    if (!m.text || title !== m.text) spec.ReadlineCaption = str(title || t);
    let ops = "q " + rgb + " RG " + rgb + " rg " + n(weight) + " w 1 J 1 j\n";
    const resources = {
      Font: { Helv: font.ref },
      ExtGState: { Tint: { Type: "ExtGState", ca: 0.18, CA: 1 } },
    };
    function include(px, py, pad) {
      rect = [
        Math.min(rect[0], px - pad),
        Math.min(rect[1], py - pad),
        Math.max(rect[2], px + pad),
        Math.max(rect[3], py + pad),
      ];
    }
    function poly(points, paint) {
      ops +=
        points.map((q, j) => xy(q) + (j ? " l" : " m")).join(" ") +
        " " +
        paint +
        "\n";
    }
    function dot([cx, cy], r) {
      const k = 0.55228475 * r;
      ops += xy([cx + r, cy]) + " m ";
      for (const p of [
        [r, k, k, r, 0, r],
        [-k, r, -r, k, -r, 0],
        [-r, -k, -k, -r, 0, -r],
        [k, -r, r, -k, r, 0],
      ])
        ops += xy(p.map((v, j) => v + (j % 2 ? cy : cx))) + " c ";
      ops += "B\n";
      include(cx, cy, r + weight / 2);
    }
    async function tag([cx, cy], s, round = false) {
      const size = (round ? 12 : 13) * unit;
      let tw, code;
      try {
        code = font.encodeText(s);
        tw = font.widthOfTextAtSize(s, size);
      } catch {
        tw = s.length * size;
      }
      const w = Math.min(tw + 12 * unit, W * 0.9),
        h = 20 * unit;
      const u = round ? cx - w / 2 : Math.max(0, Math.min(W - w, cx - w / 2)),
        v = round ? cy - h / 2 : Math.max(0, Math.min(H - h, cy - h / 2));
      if (!round) {
        include(u, v, 0);
        include(u + w, v + h, 0);
        ops += rgb + " rg " + xy([u, v, w, h]) + " re f\n";
      }
      const max = round ? 17 * unit : Math.max(unit, w - 12 * unit),
        k = Math.min(1, max / Math.max(tw, 0.001));
      if (code)
        ops +=
          "1 1 1 rg BT /Helv " +
          n(size) +
          " Tf " +
          n(k) +
          " 0 0 1 " +
          xy([u + (w - tw * k) / 2, v + 5.5 * unit]) +
          " Tm " +
          code.toString() +
          " Tj ET\n";
      else {
        // Keep non-WinAnsi note text intact in /Contents and render its glyphs locally.
        const c = document.createElement("canvas");
        c.width = Math.ceil((w / unit) * 3);
        c.height = 60;
        const pen = c.getContext("2d");
        pen.font = "bold 39px sans-serif";
        pen.fillStyle = "white";
        pen.textBaseline = "middle";
        pen.fillText(s, 18, 30, c.width - 36);
        const glyphs = await doc.embedPng(c.toDataURL());
        resources.XObject = { Caption: glyphs.ref };
        ops += "q " + xy([w, 0, 0, h, u, v]) + " cm /Caption Do Q\n";
      }
      return [u, v, w, h];
    }
    if (t === "Box" || t === "Cloud" || t === "Highlight") {
      spec.Subtype = "Square";
      if (t === "Highlight") {
        spec.Subtype = "Highlight";
        spec.QuadPoints = [
          x,
          y + height,
          x + width,
          y + height,
          x,
          y,
          x + width,
          y,
        ];
        ops += "/Tint gs " + xy([x, y, width, height]) + " re f\n";
      } else if (t === "Box") ops += xy([x, y, width, height]) + " re S\n";
      else {
        spec.BE = { S: "C", I: 1 };
        ops += xy([x, y]) + " m ";
        for (const [sx, sy, dx, dy] of [
          [x, y, width, 0],
          [x + width, y, 0, height],
          [x + width, y + height, -width, 0],
          [x, y + height, 0, -height],
        ]) {
          const steps = Math.max(
              1,
              Math.round(Math.hypot(dx, dy) / (13 * unit)),
            ),
            u = dx / steps,
            v = dy / steps;
          for (let j = 0; j < steps; j++) {
            const px = sx + u * j,
              py = sy + v * j;
            ops +=
              xy([
                px + u * 0.33 + v * 0.45,
                py + v * 0.33 - u * 0.45,
                px + u * 0.67 + v * 0.45,
                py + v * 0.67 - u * 0.45,
                px + u,
                py + v,
              ]) + " c ";
          }
        }
        ops += "h S\n";
      }
    } else if (t === "Count") {
      spec.Subtype = "Circle";
      spec.IC = color;
      ops += "1 1 1 RG " + n(1.4 * unit) + " w ";
      dot(a, 11 * unit);
      await tag(a, String(count), true);
    } else {
      if (t === "Area" || t === "Path") {
        spec.Subtype = t === "Area" ? "Polygon" : "PolyLine";
        spec.Vertices = ps.flat();
      } else if (t === "Pen") {
        spec.Subtype = "Ink";
        spec.InkList = [ps.flat()];
      } else {
        spec.Subtype = "Line";
        spec.L = ps.flat();
      }
      if (t === "Area") ops += "/Tint gs ";
      poly(ps, t === "Area" ? "h B" : "S");
      if (t === "Area") ops += "Q q " + rgb + " RG " + n(weight) + " w\n";
      if (t === "Arrow" || t === "Note") {
        const [tip, base] = t === "Arrow" ? [b, a] : [a, b];
        const ang = Math.atan2(tip[1] - base[1], tip[0] - base[0]);
        poly(
          [
            tip,
            ...[-0.36, 0.36].map((d) => [
              tip[0] - 12 * unit * Math.cos(ang + d),
              tip[1] - 12 * unit * Math.sin(ang + d),
            ]),
          ],
          "h f",
        );
        include(...tip, 12 * unit);
        spec.LE = ["None", "ClosedArrow"];
        if (t === "Note") {
          const [u, v, w, h] = await tag(b, m.text || "Note");
          delete spec.L;
          Object.assign(spec, {
            Subtype: "FreeText",
            IT: "FreeTextCallout",
            CL: [...a, ...b],
            LE: "ClosedArrow",
            Contents: str(m.text || "Note"),
            DA: P.PDFString.of("/Helv " + n(13 * unit) + " Tf 1 1 1 rg"),
          });
          spec.textRect = [u, v, u + w, v + h];
        }
      } else if (t !== "Pen") {
        ops += "1 1 1 rg ";
        for (const q of ps) dot(q, 3 * unit);
        const mid = ps.reduce(
          (r, q) => [r[0] + q[0] / ps.length, r[1] + q[1] / ps.length],
          [0, t === "Area" ? 0 : 14 * unit],
        );
        await tag(mid, title);
      }
    }
    const pad = t === "Cloud" ? 8 * unit : t === "Highlight" ? 0 : weight / 2;
    spec.Rect = rect.map((v, j) => v + (j < 2 ? -pad : pad));
    if (spec.textRect || spec.Subtype === "Square") {
      const r = spec.textRect || [x, y, x + width, y + height];
      spec.RD = r.map((v, j) => Math.abs(v - spec.Rect[j]));
      delete spec.textRect;
    }
    const ap = ctx.flateStream(ops + "Q\n", {
      Type: "XObject",
      Subtype: "Form",
      BBox: spec.Rect,
      Resources: resources,
    });
    spec.AP = { N: ctx.register(ap) };
    page.node.addAnnot(ctx.register(ctx.obj(spec)));
  }
  return doc.save();
}

// Bind to the same local raster as a JSON layer. A digest is a mismatch check,
// not authentication. No drawing filename or user identity is embedded.
async function sheetDigest(src) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(src),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
async function readPdfLayer(file, digest) {
  const { PDFDocument, PDFName } = window.PDFLib;
  const doc = await PDFDocument.load(await file.arrayBuffer(), {
    updateMetadata: false,
  });
  const fail = () => {
    throw Error(
      "Unsupported PDF comments. Load a Readline editable PDF for this exact view.",
    );
  };
  if (doc.getPageCount() !== 1) fail();
  const page = doc.getPage(0),
    get = (d, key) => d?.lookup(PDFName.of(key));
  const meta = get(page.node, "ReadlineLayer")?.decodeText();
  if (!meta || meta.length > 2000) fail();
  const { version, source, w, h, scale, factor } = JSON.parse(meta);
  if (
    version !== 1 ||
    source !== digest ||
    !Number.isFinite(factor) ||
    factor <= 0 ||
    Math.abs(page.getWidth() * factor - w) > 0.51 ||
    Math.abs(page.getHeight() * factor - h) > 0.51 ||
    page.getRotation().angle !== 0
  )
    fail();
  const arr = page.node.Annots();
  if (!arr || arr.size() > 2000) fail();
  const marks = [];
  const vector = (arr, max = 4096) => {
    if (!arr || arr.size() > max) fail();
    return arr.asArray().map((v) => v.asNumber());
  };
  const toPoints = (coords) => {
    if (coords.length % 2 !== 0) fail();
    const points = [];
    for (let k = 0; k < coords.length; k += 2) {
      const p = [
        coords[k] * factor,
        (page.getHeight() - coords[k + 1]) * factor,
      ];
      // Allow tiny decimal-rounding differences at page edges.
      points.push(
        p.map((v, j) =>
          Math.abs(v) < 1e-6
            ? 0
            : Math.abs(v - (j ? h : w)) < 1e-6
              ? j
                ? h
                : w
              : v,
        ),
      );
    }
    return points;
  };
  for (let i = 0; i < arr.size(); i++) {
    const m = arr.lookup(i),
      kind = get(m, "Subtype").toString();
    if (kind === "/Popup") continue;
    const type = get(m, "Subj")?.decodeText();
    const expected = {
      Box: "/Square",
      Cloud: "/Square",
      Note: "/FreeText",
      Count: "/Circle",
      Length: "/Line",
      Arrow: "/Line",
      Path: "/PolyLine",
      Area: "/Polygon",
      Pen: "/Ink",
      Highlight: "/Highlight",
    };
    if (expected[type] !== kind) fail();
    const [x, y, x2, y2] = vector(get(m, "Rect"), 4);
    let coords;
    if (kind === "/Square") {
      const [l, b, r, t] = vector(get(m, "RD"), 4);
      coords = [x + l, y2 - t, x2 - r, y + b];
    } else if (kind === "/Circle") coords = [(x + x2) / 2, (y + y2) / 2];
    else if (kind === "/Highlight") coords = [x, y2, x2, y];
    else if (kind === "/FreeText") {
      const cl = vector(get(m, "CL"), 6);
      coords = [...cl.slice(0, 2), ...cl.slice(-2)];
    } else if (kind === "/Ink") {
      const strokes = get(m, "InkList");
      if (strokes.size() !== 1) fail();
      coords = vector(strokes.lookup(0));
    } else coords = vector(get(m, kind === "/Line" ? "L" : "Vertices"));
    const color =
      "#" +
      vector(get(m, "C"), 3)
        .map((v) =>
          Math.round(255 * v)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("");
    const weight = get(m, "ReadlineWeight")?.asNumber();
    let text = get(m, "Contents")?.decodeText() || "";
    const suffix = get(m, "ReadlineCaption")?.decodeText();
    if (suffix && text === suffix) text = "";
    else if (suffix && text.endsWith(" · " + suffix))
      text = text.slice(0, -suffix.length - 3);
    marks.push({ type, text, weight, color, points: toPoints(coords) });
  }
  return { format: "readline-layer/1", digest, layer: { w, h, marks, scale } };
}
