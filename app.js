(async () => {
  "use strict";

  const pdfjsLib =
    await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.min.mjs");
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.worker.min.mjs";
  if (!window.jspdf) throw Error("PDF exporter unavailable");
  const QUALITY = { standard: 1500, high: 3000, ultra: 4000 },
    MAX_PIXELS = 18e6;
  const $ = (id) => document.getElementById(id);
  const state = {
    A: null,
    B: null,
    quality: "high",
    alignment: "auto",
    view: "marked",
    busy: false,
    results: null,
    anchors: [],
    roi: null,
    modal: null,
    currentChange: -1,
  };

  const escape = (s) =>
    String(s).replace(
      /[&<>\"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
    );
  const size = (n) =>
    n < 1048576
      ? Math.round(n / 1024) + " KB"
      : (n / 1048576).toFixed(1) + " MB";
  const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));
  function ready() {
    $("setup").inert = state.busy;
    $("demo").disabled = state.busy;
    const ok = state.A && state.B && !state.busy;
    $("compare").disabled = !ok;
    $("anchors").disabled = !ok;
    $("windowBtn").disabled = !ok;
  }
  function clearResults() {
    $("review").hidden = true;
    $("crops").replaceChildren();
    $("paper").replaceChildren();
    state.results = null;
    state.currentChange = -1;
    $("summary").classList.remove("show");
    $("exportCsv").disabled = true;
    $("exportPdf").disabled = true;
    $("previous").disabled = true;
    $("next").disabled = true;
    $("results").replaceChildren();
  }
  function updateStatus(done, total, text) {
    $("bar").style.width = Math.round((done / total) * 100) + "%";
    $("statusText").textContent = text;
  }
  function setSegment(id, active, attribute, callback) {
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("button[" + attribute + "]");
      if (!b) return;
      for (const x of $(id).querySelectorAll("button"))
        x.classList.toggle("active", x === b);
      callback(b.getAttribute(attribute));
    });
  }

  function allowClear() {
    return (
      !changeLocations().some(
        ({ box }) =>
          box.note || (box.decision && box.decision !== "Unreviewed"),
      ) ||
      confirm(
        "Discard decisions and notes? Cancel to export your review first.",
      )
    );
  }
  async function loadFiles(files, demo = false) {
    if (state.busy || !allowClear()) return;
    const pending = {};
    state.busy = true;
    ready();
    try {
      for (const [key, file] of Object.entries(files)) {
        const task = pdfjsLib.getDocument({
          data: await file.arrayBuffer(),
          isEvalSupported: false,
          useSystemFonts: true,
          stopAtErrors: true,
        });
        pending[key] = { task, file };
        const pdf = await task.promise;
        Object.assign(pending[key], { pdf, pages: pdf.numPages });
      }
      clearResults();
      for (const [key, value] of Object.entries(pending)) {
        state[key]?.task.destroy().catch(console.warn);
        state[key] = value;
        $("info" + key).textContent =
          value.file.name +
          " · " +
          value.pages +
          " sheet" +
          (value.pages === 1 ? "" : "s") +
          " · " +
          size(value.file.size);
      }
      $("results").innerHTML =
        '<div class="notice empty">' +
        (state.A && state.B
          ? "Ready to compare. Check the page order and select Compare drawings."
          : "Load the other drawing revision to begin.") +
        "</div>";
      state.roi = null;
      state.anchors = [];
      $("pages").value = "All";
      if (state.alignment === "manual") activateAlign("auto");
    } catch (err) {
      for (const v of Object.values(pending))
        v.task.destroy().catch(console.warn);
      console.error(err);
      alert("Could not open the drawing. Choose an unlocked, valid PDF.");
      return;
    } finally {
      state.busy = false;
      ready();
    }
    if (demo) {
      activateAlign("page");
      document.querySelector('[data-quality="standard"]').click();
      $("sensitivity").value = "6";
      $("sensitivityValue").textContent = "6";
      await compare();
    }
  }
  function sample(revised) {
    const doc = new window.jspdf.jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });
    doc.setDrawColor(28, 49, 68).setTextColor(28, 49, 68).setLineWidth(0.35);
    doc.rect(10, 10, 277, 190);
    doc.line(10, 174, 287, 174);
    doc.setFontSize(15);
    doc.text("A-101     /     WORKSHOP      +      ASSEMBLY", 17, 189);
    doc.setFontSize(10);
    doc.text("DEMO   /   FLOOR PLAN     01", 229, 189);
    for (let i = 0; i < 4; i++) {
      const x = 36 + i * 75;
      doc.circle(x, 22, 4);
      doc.text("ABCD"[i], x, 23, { align: "center" });
    }
    doc.setLineWidth(1.6);
    doc.rect(36, 34, 225, 126);
    doc.line(111, 34, 111, 85);
    doc.line(111, 99, 111, 160);
    doc.line(36, 102, 111, 102);
    doc.setLineWidth(0.4);
    doc.line(111, 85, 97, 85);
    doc.line(97, 85, 111, 99);
    doc.text("STOCK", 64, 48);
    doc.text("OFFICE", 64, 118);
    doc.text("ASSEMBLY", 173, 48);
    for (const x of [133, 177, 221])
      for (const y of [63, 119]) {
        if (revised && x === 133 && y === 63) continue;
        doc.rect(x, y, 23, 12);
        doc.line(x, y + 6, x + 23, y + 6);
      }
    doc.rect(52, 128, revised ? 37 : 24, 11);
    if (revised) {
      doc.circle(220, 96, 6);
      doc.line(214, 96, 226, 96);
      doc.line(220, 90, 220, 102);
    }
    return new File(
      [doc.output("arraybuffer")],
      "Workshop-" + (revised ? "B" : "A") + ".pdf",
      { type: "application/pdf" },
    );
  }
  $("demo").onclick = () =>
    loadFiles({ A: sample(false), B: sample(true) }, true);

  function addDrop(dropId, inputId, infoId, key) {
    const drop = $(dropId),
      input = $(inputId),
      info = $(infoId);
    const accept = (file) => {
      input.value = "";
      if (file) loadFiles({ [key]: file });
    };
    input.addEventListener("change", () => accept(input.files[0]));
    ["dragenter", "dragover"].forEach((t) =>
      drop.addEventListener(t, (e) => {
        e.preventDefault();
        drop.classList.add("drag");
      }),
    );
    ["dragleave", "drop"].forEach((t) =>
      drop.addEventListener(t, (e) => {
        e.preventDefault();
        drop.classList.remove("drag");
      }),
    );
    drop.addEventListener("drop", (e) => accept(e.dataTransfer.files[0]));
  }
  addDrop("dropA", "fileA", "infoA", "A");
  addDrop("dropB", "fileB", "infoB", "B");

  async function renderPage(pdf, pageNo, target) {
    const page = await pdf.getPage(pageNo),
      base = page.getViewport({ scale: 1 });
    let scale = target / base.width;
    if (base.width * base.height * scale * scale > MAX_PIXELS)
      scale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
    const viewport = page.getViewport({ scale }),
      canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return { canvas, scale, pageWidth: base.width, pageHeight: base.height };
  }
  function pad(canvas, w, h) {
    if (canvas.width === w && canvas.height === h) return canvas;
    const c = document.createElement("canvas"),
      x = c.getContext("2d", { willReadFrequently: true });
    c.width = w;
    c.height = h;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, w, h);
    x.drawImage(canvas, 0, 0);
    return c;
  }
  function pixels(canvas) {
    return canvas
      .getContext("2d", { willReadFrequently: true })
      .getImageData(0, 0, canvas.width, canvas.height).data;
  }
  function luminance(p, i) {
    return (p[i] * 3 + p[i + 1] * 4 + p[i + 2]) >> 3;
  }
  function markupPixel(p, i) {
    const r = p[i],
      g = p[i + 1],
      b = p[i + 2],
      hi = Math.max(r, g, b),
      lo = Math.min(r, g, b);
    if (hi < 110 || hi - lo < 58) return false;
    return (
      (r > g * 1.22 && r > b * 1.15) || (r > 125 && b > 75 && g < r * 0.72)
    );
  }
  function grow(mask, w, h, r) {
    if (!r) return new Uint8Array(mask);
    const hpass = new Uint8Array(mask.length),
      out = new Uint8Array(mask.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++)
          if (mask[y * w + xx]) {
            hpass[y * w + x] = 1;
            break;
          }
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++)
          if (hpass[yy * w + x]) {
            out[y * w + x] = 1;
            break;
          }
      }
    return out;
  }
  function inkMask(p, w, h, ignoreColour) {
    const out = new Uint8Array(w * h),
      coloured = new Uint8Array(w * h),
      cut = 186 + +$("sensitivity").value * 5;
    for (let n = 0, i = 0; n < out.length; n++, i += 4) {
      if (ignoreColour && markupPixel(p, i)) coloured[n] = 1;
      else if (luminance(p, i) < cut) out[n] = 1;
    }
    if (ignoreColour) {
      const halo = grow(coloured, w, h, 2);
      for (let i = 0; i < out.length; i++) if (halo[i]) out[i] = 0;
    }
    return out;
  }
  // Long, thin wire runs and page frames are weak alignment anchors: repeated wires can
  // make a small spacing drift look like a complete redraw. Keep a separate mask for them.

  function withoutMask(mask, remove) {
    const out = new Uint8Array(mask.length);
    for (let i = 0; i < out.length; i++) if (mask[i] && !remove[i]) out[i] = 1;
    return out;
  }
  function anyInk(mask) {
    for (let i = 0; i < mask.length; i++) if (mask[i]) return true;
    return false;
  }
  function bounds(mask, w, h) {
    let x0 = w,
      y0 = h,
      x1 = -1,
      y1 = -1;
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++)
        if (mask[i]) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    return x1 < 0
      ? { x: 0, y: 0, w, h }
      : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  // Matrix maps comparison-space A coordinates to source B coordinates.
  function ident() {
    return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, kind: "PAGE" };
  }
  function inverse(m) {
    const det = m.a * m.d - m.b * m.c;
    if (Math.abs(det) < 1e-8) return null;
    return {
      a: m.d / det,
      b: -m.b / det,
      c: -m.c / det,
      d: m.a / det,
      e: (m.c * m.f - m.d * m.e) / det,
      f: (m.b * m.e - m.a * m.f) / det,
    };
  }
  function point(m, x, y) {
    return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
  }
  function gray(p, w, h, ignoreColour) {
    const g = new Uint8Array(w * h);
    for (let n = 0, i = 0; n < g.length; n++, i += 4)
      g[n] = ignoreColour && markupPixel(p, i) ? 255 : luminance(p, i);
    return g;
  }
  function scoreTransform(a, b, focusA, focusB, w, h, m, stride, roi) {
    let sum = 0,
      n = 0;
    const rx = roi ? Math.floor(roi.x * w) : 0,
      ry = roi ? Math.floor(roi.y * h) : 0,
      rw = roi ? Math.ceil(roi.w * w) : w,
      rh = roi ? Math.ceil(roi.h * h) : h;
    for (let y = ry; y < Math.min(h, ry + rh); y += stride)
      for (let x = rx; x < Math.min(w, rx + rw); x += stride) {
        const i = y * w + x,
          bx = Math.round(m.a * x + m.c * y + m.e),
          by = Math.round(m.b * x + m.d * y + m.f);
        if (bx < 0 || by < 0 || bx >= w || by >= h) continue;
        const bi = by * w + bx;
        if (!focusA[i] && !focusB[bi]) continue;
        sum += Math.abs(a[i] - b[bi]);
        n++;
      }
    if (n < 4) return 1e9;
    return sum / n;
  }
  function refineTranslation(a, b, focusA, focusB, w, h, base, roi) {
    let best = {
      m: { ...base },
      score: Infinity,
    };
    const passes = [
      { range: 96, step: 8, stride: 14 },
      { range: 12, step: 2, stride: 5 },
      { range: 3, step: 1, stride: 2 },
    ];
    for (const pass of passes) {
      // Scores from different sampling intervals cannot be compared directly.
      const score = (m) =>
        scoreTransform(a, b, focusA, focusB, w, h, m, pass.stride, roi);
      best.score = score(best.m);
      for (const candidate of [base, ident()]) {
        const s = score(candidate);
        if (s <= best.score) best = { m: { ...candidate }, score: s };
      }
      const centre = { ...best.m };
      for (let dy = -pass.range; dy <= pass.range; dy += pass.step)
        for (let dx = -pass.range; dx <= pass.range; dx += pass.step) {
          const m = { ...centre, e: centre.e + dx, f: centre.f + dy },
            s = scoreTransform(a, b, focusA, focusB, w, h, m, pass.stride, roi);
          if (s < best.score) {
            best = { m, score: s };
          }
        }
    }
    return best;
  }
  function autoMatrix(pA, pB, maskA, maskB, w, h, ignoreColour, roi) {
    // A sparse drawing can fall between coarse samples. Never move identical images.
    if (pA.every((v, i) => v === pB[i]))
      return { ...ident(), kind: "AUTO", score: 0 };
    const a = bounds(maskA, w, h),
      b = bounds(maskB, w, h),
      sx = b.w / a.w,
      sy = b.h / a.h;
    let base = ident();
    if (
      Number.isFinite(sx) &&
      Number.isFinite(sy) &&
      sx > 0.94 &&
      sx < 1.06 &&
      sy > 0.94 &&
      sy < 1.06
    ) {
      base = {
        a: sx,
        b: 0,
        c: 0,
        d: sy,
        e: b.x - sx * a.x,
        f: b.y - sy * a.y,
        kind: "AUTO",
      };
    }
    const result = refineTranslation(
      gray(pA, w, h, ignoreColour),
      gray(pB, w, h, ignoreColour),
      maskA,
      maskB,
      w,
      h,
      base,
      roi,
    );
    result.m.kind = "AUTO";
    result.m.score = result.score;
    return result.m;
  }
  function affineFromAnchors(anchors, w, h) {
    if (anchors.length !== 3) return null;
    const p = anchors.map((x) => ({ x: x.a.x * w, y: x.a.y * h })),
      q = anchors.map((x) => ({ x: x.b.x * w, y: x.b.y * h }));
    const det =
      p[0].x * (p[1].y - p[2].y) +
      p[1].x * (p[2].y - p[0].y) +
      p[2].x * (p[0].y - p[1].y);
    if (Math.abs(det) < 1e-7) return null;
    const solve = (v) => ({
      x:
        (v[0] * (p[1].y - p[2].y) +
          v[1] * (p[2].y - p[0].y) +
          v[2] * (p[0].y - p[1].y)) /
        det,
      y:
        (v[0] * (p[2].x - p[1].x) +
          v[1] * (p[0].x - p[2].x) +
          v[2] * (p[1].x - p[0].x)) /
        det,
      z:
        (v[0] * (p[1].x * p[2].y - p[2].x * p[1].y) +
          v[1] * (p[2].x * p[0].y - p[0].x * p[2].y) +
          v[2] * (p[0].x * p[1].y - p[1].x * p[0].y)) /
        det,
    });
    const x = solve(q.map((v) => v.x)),
      y = solve(q.map((v) => v.y));
    return { a: x.x, b: y.x, c: x.y, d: y.y, e: x.z, f: y.z, kind: "MANUAL" };
  }
  function warp(source, w, h, m) {
    const inv = inverse(m);
    if (!inv) return source;
    const c = document.createElement("canvas"),
      ctx = c.getContext("2d", { willReadFrequently: true });
    c.width = w;
    c.height = h;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.setTransform(inv.a, inv.b, inv.c, inv.d, inv.e, inv.f);
    ctx.drawImage(source, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return c;
  }

  function roundedRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // CAD reviewers asked for clean boxes, not numbered badges. Keep a thin red frame tight to ink.
  function highlight(ctx, box) {
    const r = Math.max(3, Math.min(9, Math.min(box.w, box.h) / 7));
    ctx.save();
    roundedRect(ctx, box.x, box.y, box.w, box.h, r);
    ctx.fillStyle = "rgba(217,43,58,.045)";
    ctx.fill();
    ctx.strokeStyle = "#d92b3a";
    ctx.lineWidth = Math.max(1.5, Math.round(ctx.canvas.width / 1700));
    ctx.stroke();
    ctx.restore();
  }
  function markupCanvas(base, changes, dim) {
    const c = document.createElement("canvas"),
      ctx = c.getContext("2d");
    c.width = base.width;
    c.height = base.height;
    ctx.drawImage(base, 0, 0);
    if (dim) {
      ctx.fillStyle = "rgba(255,255,255,.52)";
      ctx.fillRect(0, 0, c.width, c.height);
      for (const b of changes)
        ctx.drawImage(base, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
    }
    changes.forEach((b, i) => highlight(ctx, b, i + 1));
    return c;
  }
  function overlayCanvas(a, b, oldOnly, newOnly, w, h, changes) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d"),
      img = ctx.createImageData(w, h),
      d = img.data,
      pa = pixels(a),
      pb = pixels(b);
    for (let i = 0; i < w * h; i++) {
      const j = i * 4;
      if (oldOnly[i]) {
        d[j] = 0;
        d[j + 1] = 127;
        d[j + 2] = 139;
      } else if (newOnly[i]) {
        d[j] = 200;
        d[j + 1] = 37;
        d[j + 2] = 45;
      } else {
        const v = Math.min(luminance(pa, j), luminance(pb, j));
        d[j] = d[j + 1] = d[j + 2] = v < 215 ? v : 255;
      }
      d[j + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    for (let i = 0; i < changes.length; i++) highlight(ctx, changes[i], i + 1);
    return c;
  }

  function normalText(s) {
    return s
      .replace(/\s+/g, " ")
      .replace(/[‐‑–—]/g, "-")
      .trim()
      .toUpperCase();
  }
  function tagLike(s) {
    return (
      s.length >= 3 &&
      s.length <= 52 &&
      /[A-Z]/.test(s) &&
      /\d/.test(s) &&
      !/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(s)
    );
  }
  async function textItems(pdf, pageNo, render) {
    const page = await pdf.getPage(pageNo);
    try {
      const content = await page.getTextContent(),
        out = [];
      for (const item of content.items) {
        const text = normalText(item.str || "");
        if (!tagLike(text)) continue;
        const t = item.transform,
          h = Math.max(3, Math.hypot(t[2], t[3]) * render.scale);
        out.push({
          text,
          x: t[4] * render.scale,
          y: (render.pageHeight - t[5]) * render.scale - h,
          w: Math.max(1, item.width * render.scale),
          h,
        });
      }
      return out;
    } catch (_) {
      return [];
    }
  }
  function hits(changes, x, y, w, h) {
    return changes.some(
      (b) => x + w >= b.x && x <= b.x + b.w && y + h >= b.y && y <= b.y + b.h,
    );
  }
  function tagChanges(a, b, changes, m) {
    const inv = inverse(m);
    if (!inv) return { add: [], remove: [], available: false };
    const movedB = b.map((t) => ({ ...t, ...point(inv, t.x, t.y) })),
      used = new Uint8Array(a.length),
      add = [],
      remove = [];
    for (const t of movedB) {
      if (!hits(changes, t.x, t.y, t.w, t.h)) continue;
      let found = -1,
        best = 1e9;
      for (let i = 0; i < a.length; i++) {
        if (used[i] || a[i].text !== t.text) continue;
        const d = Math.hypot(a[i].x - t.x, a[i].y - t.y);
        if (d < best) {
          best = d;
          found = i;
        }
      }
      if (found >= 0 && best < Math.max(32, t.h * 4)) used[found] = 1;
      else add.push(t.text);
    }
    for (let i = 0; i < a.length; i++)
      if (!used[i] && hits(changes, a[i].x, a[i].y, a[i].w, a[i].h))
        remove.push(a[i].text);
    return {
      add: [...new Set(add)].sort(),
      remove: [...new Set(remove)].sort(),
      available: a.length || b.length,
    };
  }

  async function analysePair(ra, rb, options) {
    const w = Math.max(ra.canvas.width, rb.canvas.width),
      h = Math.max(ra.canvas.height, rb.canvas.height),
      a = pad(ra.canvas, w, h),
      b = pad(rb.canvas, w, h),
      pa = pixels(a),
      pb = pixels(b),
      maskA = inkMask(pa, w, h, options.ignoreMarkup),
      maskB = inkMask(pb, w, h, options.ignoreMarkup),
      lineA = longLineMask(maskA, w, h),
      lineB = longLineMask(maskB, w, h),
      anchorA = withoutMask(maskA, lineA),
      anchorB = withoutMask(maskB, lineB),
      focusA = anyInk(anchorA) ? anchorA : maskA,
      focusB = anyInk(anchorB) ? anchorB : maskB;
    let matrix = ident();
    if (options.alignment === "auto")
      matrix = autoMatrix(
        pa,
        pb,
        focusA,
        focusB,
        w,
        h,
        options.ignoreMarkup,
        options.roi,
      );
    else if (options.alignment === "manual") {
      matrix = affineFromAnchors(state.anchors, w, h);
      if (!matrix)
        throw new Error("Manual alignment needs three valid point pairs.");
    }
    const aligned = warp(b, w, h, matrix),
      maskAligned = inkMask(pixels(aligned), w, h, options.ignoreMarkup),
      lineAligned = longLineMask(maskAligned, w, h),
      comparison = compareInk(
        maskA,
        maskAligned,
        lineA,
        lineAligned,
        w,
        h,
        options.roi,
        options.sensitivity,
      ),
      changes = flagDrift(changesFromMask(comparison.all, w, h), w, h),
      marked = markupCanvas(aligned, changes, options.dimmer),
      overlay = overlayCanvas(
        a,
        aligned,
        comparison.oldOnly,
        comparison.newOnly,
        w,
        h,
        changes,
      );
    return {
      w,
      h,
      a,
      b,
      aligned,
      marked,
      overlay,
      matrix,
      changes,
      comparison,
    };
  }
  function matrixNote(m) {
    if (m.kind === "PAGE") return "PAGE ALIGN";
    if (m.kind === "MANUAL") return "MANUAL 3-POINT ALIGN";
    const scale = (
      ((Math.hypot(m.a, m.b) + Math.hypot(m.c, m.d)) / 2) *
      100
    ).toFixed(2);
    return "AUTO ALIGN · " + scale + "% SCALE";
  }

  async function compare() {
    if (state.busy || !state.A || !state.B) return;
    if (state.alignment === "manual" && state.anchors.length !== 3) {
      openAnchors();
      return;
    }
    const all = Math.max(state.A.pages, state.B.pages),
      pages = parsePages($("pages").value, all);
    if (!pages.length) {
      alert("Enter sheet numbers in range 1 to " + all + " (e.g. 1 or 1-3).");
      return;
    }
    if (!allowClear()) return;
    state.busy = true;
    ready();
    clearResults();
    $("status").classList.add("show");
    state.settings = [
      state.alignment,
      state.quality,
      "sensitivity " + $("sensitivity").value,
      $("ignoreMarkup").checked ? "color filter on" : "color filter off",
      state.roi
        ? "window x/y/w/h " +
          ["x", "y", "w", "h"]
            .map((k) => (state.roi[k] * 100).toFixed(1) + "%")
            .join("/")
        : "full sheet",
    ].join(" · ");
    const options = {
        sensitivity: Number($("sensitivity").value),
        alignment: state.alignment,
        ignoreMarkup: $("ignoreMarkup").checked,
        dimmer: $("dimmer").checked,
        roi: state.roi,
      },
      results = [];
    try {
      for (let index = 0; index < pages.length; index++) {
        const page = pages[index];
        updateStatus(
          index,
          pages.length,
          "ALIGNING + COMPARING SHEET " +
            page +
            " (" +
            (index + 1) +
            " / " +
            pages.length +
            ")",
        );
        await nextFrame();
        if (page <= state.A.pages && page <= state.B.pages) {
          const [ra, rb] = await Promise.all([
            renderPage(state.A.pdf, page, QUALITY[state.quality]),
            renderPage(state.B.pdf, page, QUALITY[state.quality]),
          ]);
          const [textA, textB] = await Promise.all([
              textItems(state.A.pdf, page, ra),
              textItems(state.B.pdf, page, rb),
            ]),
            analysis = await analysePair(ra, rb, options),
            tags = tagChanges(textA, textB, analysis.changes, analysis.matrix);
          for (const box of analysis.changes)
            box.tags = tagChanges(textA, textB, [box], analysis.matrix);
          results.push({
            page,
            status: analysis.changes.length ? "changed" : "same",
            w: analysis.w,
            h: analysis.h,
            matrix: analysis.matrix,
            changes: analysis.changes,
            tags,
            imgA: analysis.a.toDataURL("image/jpeg", 0.9),
            imgB: analysis.aligned.toDataURL("image/jpeg", 0.9),
            imgMarked: analysis.marked.toDataURL("image/jpeg", 0.9),
            imgOverlay: analysis.overlay.toDataURL("image/jpeg", 0.9),
          });
        } else if (page <= state.B.pages) {
          const r = await renderPage(state.B.pdf, page, QUALITY[state.quality]),
            c = r.canvas,
            ctx = c.getContext("2d");
          ctx.strokeStyle = "#e86b20";
          ctx.lineWidth = Math.max(3, c.width / 600);
          ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
          results.push({
            page,
            status: "added",
            w: c.width,
            h: c.height,
            matrix: ident(),
            changes: [{ x: 8, y: 8, w: c.width - 16, h: c.height - 16 }],
            tags: null,
            imgA: null,
            imgB: c.toDataURL("image/jpeg", 0.9),
            imgMarked: c.toDataURL("image/jpeg", 0.9),
            imgOverlay: null,
          });
        } else {
          const r = await renderPage(state.A.pdf, page, QUALITY[state.quality]);
          results.push({
            page,
            status: "removed",
            w: r.canvas.width,
            h: r.canvas.height,
            matrix: ident(),
            changes: [
              { x: 8, y: 8, w: r.canvas.width - 16, h: r.canvas.height - 16 },
            ],
            tags: null,
            imgA: r.canvas.toDataURL("image/jpeg", 0.9),
            imgB: null,
            imgMarked: null,
            imgOverlay: null,
          });
        }
        updateStatus(
          index + 1,
          pages.length,
          "COMPARED SHEET " +
            page +
            " (" +
            (index + 1) +
            " / " +
            pages.length +
            ")",
        );
      }
      state.results = results;
      renderSummary();
      renderResults();
      $("exportCsv").disabled = false;
      $("exportPdf").disabled = false;
      const count = changeLocations().length;
      $("previous").disabled = !count;
      $("next").disabled = !count;
      if (count) navigate(1);
      else $("summary").scrollIntoView({ block: "center" });
    } catch (err) {
      console.error(err);
      $("results").innerHTML =
        '<div class="notice empty">Comparison stopped: ' +
        escape(err.message || String(err)) +
        "</div>";
    } finally {
      state.busy = false;
      ready();
      $("status").classList.remove("show");
    }
  }
  $("compare").addEventListener("click", compare);

  function renderSummary() {
    const r = state.results,
      changed = r.filter((x) => x.status === "changed"),
      regions = changed.reduce((n, x) => n + x.changes.length, 0),
      adds = changed.reduce((n, x) => n + (x.tags ? x.tags.add.length : 0), 0),
      removes = changed.reduce(
        (n, x) => n + (x.tags ? x.tags.remove.length : 0),
        0,
      ),
      added = r.filter((x) => x.status === "added").length,
      removed = r.filter((x) => x.status === "removed").length;
    let words =
      r.length +
      (r.length === 1 ? " SHEET" : " SHEETS") +
      " · " +
      (changed.length
        ? "<b>" + changed.length + " CHANGED</b>"
        : "0 REGIONS ON MATCHED SHEETS") +
      (regions ? " · <b>" + regions + " REGIONS</b>" : "") +
      (adds || removes
        ? " · <b>" + adds + " TAGS ADDED / " + removes + " REMOVED</b>"
        : "") +
      (added ? " · <b>" + added + " ADDED</b>" : "") +
      (removed ? " · <b>" + removed + " REMOVED</b>" : "");
    if (state.roi) words += " · WINDOW ACTIVE";
    $("summaryText").innerHTML = words;
    $("summary").classList.add("show");
  }
  function figure(caption, src, alt) {
    return (
      '<figure class="figure"><figcaption class="caption">' +
      caption +
      "</figcaption>" +
      (src
        ? '<img class="drawing" src="' + src + '" alt="' + alt + '">'
        : '<div class="notice empty">Not present in this revision</div>') +
      "</figure>"
    );
  }
  function register(tags) {
    if (!tags || !tags.available || (!tags.add.length && !tags.remove.length))
      return "";
    const rows = (items, klass, sign) =>
      items.length
        ? items
            .slice(0, 24)
            .map(
              (x) =>
                '<div class="tag-row ' +
                klass +
                '">' +
                sign +
                " " +
                escape(x) +
                "</div>",
            )
            .join("")
        : '<div class="tag-row">—</div>';
    return (
      '<section class="register"><h3>TAG CHANGES IN REGIONS</h3><div class="tag-grid"><div>' +
      rows(tags.add, "added", "+") +
      "</div><div>" +
      rows(tags.remove, "removed", "−") +
      "</div></div><p>Only tag-like text located inside a flagged region is listed. Short raw PDF fragments and general headings are excluded.</p></section>"
    );
  }
  function renderResults() {
    if (!state.results) return;
    const out = [];
    for (const item of state.results) {
      if (item.status === "same" && !$("showSame").checked) continue;
      let body;
      if (item.status === "removed")
        body =
          '<div class="card-body">' +
          figure("A · REMOVED IN REVISED SET", item.imgA, "Removed sheet") +
          "</div>";
      else if (item.status === "added")
        body = figure("B · NEW SHEET", item.imgB, "New sheet");
      else if (state.view === "split")
        body =
          '<div class="card-body split">' +
          figure("A · PREVIOUS REVISION", item.imgA, "Previous revision") +
          figure(
            "B · ALIGNED REVISION WITH MARKS",
            item.imgMarked,
            "Revised drawing with marks",
          ) +
          "</div>";
      else if (state.view === "overlay")
        body =
          '<div class="card-body">' +
          figure(
            "OVERLAY · TEAL = PREVIOUS ONLY · RED = REVISED ONLY",
            item.imgOverlay,
            "Overlay comparison",
          ) +
          "</div>";
      else
        body =
          '<div class="card-body">' +
          figure(
            "B · ALIGNED REVISION WITH MARKS",
            item.imgMarked,
            "Revised drawing with marks",
          ) +
          "</div>";
      const changed = item.status === "changed",
        kind = changed
          ? "changed"
          : item.status === "same"
            ? "same"
            : "changed",
        label = changed
          ? item.changes.length +
            " " +
            (item.changes.length === 1 ? "REGION" : "REGIONS")
          : item.status === "same"
            ? "NO REGIONS FLAGGED"
            : item.status.toUpperCase() + " SHEET";
      out.push(
        '<article class="card" id="sheet-' +
          item.page +
          '"><div class="card-head"><span class="sheet">SHEET ' +
          String(item.page).padStart(2, "0") +
          '</span><span class="chip ' +
          kind +
          '">' +
          label +
          '</span><span class="shift">' +
          matrixNote(item.matrix) +
          "</span></div>" +
          body +
          register(item.tags) +
          "</article>",
      );
    }
    $("results").innerHTML =
      out.join("") ||
      '<div class="notice empty">No regions flagged in this range. Enable “Show unchanged sheets” to inspect every page.</div>';
  }
  function changeLocations() {
    if (!state.results) return [];
    const list = [];
    for (const item of state.results)
      if (
        item.status === "changed" ||
        item.status === "added" ||
        item.status === "removed"
      )
        for (let i = 0; i < item.changes.length; i++)
          list.push({ item, box: item.changes[i], index: i });
    return list;
  }
  function crop(item, b) {
    const width = Math.max(b.w * 1.5, b.h * 2.65 * 1.5, item.w * 0.16),
      height = width / 2.65;
    const x = b.x + (b.w - width) / 2,
      y = b.y + (b.h - height) / 2;
    const style = (left, top, w, h) =>
      "left:" +
      (100 * (left - x)) / width +
      "%;top:" +
      (100 * (top - y)) / height +
      "%;width:" +
      (100 * w) / width +
      "%;height:" +
      (100 * h) / height +
      "%";
    function side(name, image) {
      return (
        "<figure><figcaption>" +
        name +
        '</figcaption><div class="crop">' +
        (image
          ? '<img alt="' +
            name +
            '" style="' +
            style(0, 0, item.w, item.h) +
            '" src="' +
            image +
            '"><i style="' +
            style(b.x, b.y, b.w, b.h) +
            '"></i>'
          : "Absent from this set") +
        "</div></figure>"
      );
    }
    return (
      side("A   /   PREVIOUS", item.imgA) + side("B   /   REVISED", item.imgB)
    );
  }
  function label({ item, box, index }) {
    return (
      "Sheet " +
      item.page +
      " · Region " +
      (index + 1) +
      (box.drift ? " · Check alignment" : "") +
      (item.status === "changed" ? "" : " · Sheet " + item.status)
    );
  }
  function count() {
    const all = changeLocations();
    const pending = all.filter(
      ({ box }) => !box.decision || box.decision === "Unreviewed",
    ).length;
    $("counter").textContent =
      label(all[state.currentChange]) +
      "   /   " +
      (state.currentChange + 1) +
      " of " +
      all.length +
      "   /   " +
      pending +
      " unreviewed";
  }
  function navigate(direction) {
    const all = changeLocations();
    if (!all.length) return;
    state.currentChange =
      (state.currentChange + direction + all.length) % all.length;
    const { item, box } = all[state.currentChange];
    $("review").hidden = false;
    count();
    $("crops").innerHTML = crop(item, box);
    $("decision").value = box.decision || "Unreviewed";
    $("note").value = box.note || "";
    $("full").href = "#sheet-" + item.page;
    document
      .querySelectorAll(".card.focus")
      .forEach((el) => el.classList.remove("focus"));
    $("sheet-" + item.page)?.classList.add("focus");
    $("summary").scrollIntoView({ block: "start" });
  }
  $("decision").onchange = (e) => {
    changeLocations()[state.currentChange].box.decision = e.target.value;
    count();
  };
  window.addEventListener("beforeunload", (e) => {
    if (
      changeLocations().some(
        ({ box }) =>
          box.note || (box.decision && box.decision !== "Unreviewed"),
      )
    ) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  $("note").oninput = (e) => {
    changeLocations()[state.currentChange].box.note = e.target.value;
  };
  $("report").onclick = async () => {
    const rows = changeLocations(),
      paper = $("paper");
    if (rows.length > 100) {
      alert(
        "Print up to 100 regions at once. Export CSV for the full set or compare fewer pages.",
      );
      return;
    }
    paper.innerHTML =
      "<h1>Redline Review &nbsp; / &nbsp; Change register</h1><p>" +
      escape(state.A.file.name) +
      " → " +
      escape(state.B.file.name) +
      "</p><p>" +
      escape(state.settings) +
      "<br>Sheets in scope · " +
      state.results
        .map((i) => i.page + " (" + i.changes.length + ")")
        .join(", ") +
      "</p><p>Counts indicate flagged regions. Check original drawings before approval.</p>" +
      rows
        .map(
          (row) =>
            "<article><h2>" +
            label(row) +
            " &nbsp; / &nbsp; " +
            escape(row.box.decision || "Unreviewed") +
            '</h2><div class="pair">' +
            crop(row.item, row.box) +
            "</div><p>" +
            escape(row.box.note || "") +
            "</p></article>",
        )
        .join("");
    try {
      await Promise.all(
        [...paper.querySelectorAll("img")].map((img) => img.decode()),
      );
      window.print();
    } catch (err) {
      console.error(err);
      alert(
        "Review images could not be prepared. Export CSV or try fewer pages.",
      );
    }
  };
  window.addEventListener("afterprint", () => $("paper").replaceChildren());
  $("exportCsv").onclick = () => {
    const rows = [
      [
        "Previous PDF",
        "Revised PDF",
        "Sheet",
        "Sheet status",
        "Region",
        "Decision",
        "Note",
        "Check alignment",
        "X px",
        "Y px",
        "Width px",
        "Height px",
        "Added tags",
        "Removed tags",
        "Settings",
      ],
    ];
    for (const item of state.results) {
      const prefix = [
        state.A.file.name,
        state.B.file.name,
        item.page,
        item.status,
      ];
      if (!item.changes.length)
        rows.push([...prefix, ...Array(10).fill(""), state.settings]);
      item.changes.forEach((b, i) =>
        rows.push([
          ...prefix,
          i + 1,
          b.decision || "Unreviewed",
          b.note,
          b.drift ? "Yes" : "",
          b.x,
          b.y,
          b.w,
          b.h,
          b.tags?.add.join(" | "),
          b.tags?.remove.join(" | "),
          state.settings,
        ]),
      );
    }
    const blob = new Blob(
      ["\uFEFF", rows.map((row) => row.map(csvEscape).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = state.B.file.name.replace(/\.pdf$/i, "") + "-review.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  $("previous").addEventListener("click", () => navigate(-1));
  $("next").addEventListener("click", () => navigate(1));
  $("showSame").addEventListener("change", renderResults);

  function previewData() {
    return Promise.all([
      renderPage(state.A.pdf, 1, 1500),
      renderPage(state.B.pdf, 1, 1500),
    ]).then(([a, b]) => ({
      a: a.canvas.toDataURL("image/jpeg", 0.92),
      b: b.canvas.toDataURL("image/jpeg", 0.92),
    }));
  }
  function markerHtml(points, side) {
    return points
      .map((p, i) => {
        const q = p[side];
        return q
          ? '<i class="point ' +
              (side === "b" ? "b" : "") +
              '" style="left:' +
              q.x * 100 +
              "%;top:" +
              q.y * 100 +
              '%">' +
              (i + 1) +
              "</i>"
          : "";
      })
      .join("");
  }
  async function openAnchors() {
    if (!state.A || !state.B) return;
    state.modal = {
      type: "anchors",
      stage: state.anchors.length ? "a" : "a",
      pending: null,
      preview: null,
    };
    $("modal").classList.add("show");
    $("modalContent").innerHTML =
      '<div class="modal-head"><div><h2>Manual alignment — three matching points</h2><p>Use stable drawing geometry: border intersections, terminal corners, or grid intersections. Do not use a revision cloud, text, or page edge.</p></div><span class="spacer"></span><button class="button" id="closeModal">Close</button></div><div class="modal-body"><div class="notice warn">Loading the first sheet preview…</div></div>';
    try {
      state.modal.preview = await previewData();
      renderAnchorModal();
    } catch (err) {
      $("modalContent").querySelector(".modal-body").innerHTML =
        '<div class="notice warn">Could not render a preview: ' +
        escape(err.message || err) +
        "</div>";
    }
  }
  function renderAnchorModal() {
    const m = state.modal,
      pairs = state.anchors.length,
      stage = m.pending ? "B" : "A",
      instruction =
        "Point " +
        (pairs + 1) +
        " of 3: click " +
        (stage === "A"
          ? "the previous drawing first."
          : "the matching location in the revised drawing.");
    $("modalContent").innerHTML =
      '<div class="modal-head"><div><h2>Manual alignment — three matching points</h2><p>' +
      instruction +
      '</p></div><span class="spacer"></span><button class="button" id="closeModal">Close</button></div><div class="modal-body"><div class="align-grid"><div><p class="caption">A · PREVIOUS</p><div class="align-pane" id="anchorA"><img src="' +
      m.preview.a +
      '">' +
      markerHtml(state.anchors, "a") +
      (m.pending
        ? '<i class="point" style="left:' +
          m.pending.x * 100 +
          "%;top:" +
          m.pending.y * 100 +
          '%">' +
          (pairs + 1) +
          "</i>"
        : "") +
      '</div></div><div><p class="caption">B · REVISED</p><div class="align-pane" id="anchorB"><img src="' +
      m.preview.b +
      '">' +
      markerHtml(state.anchors, "b") +
      '</div></div></div></div><div class="modal-foot"><span class="spacer"></span><button class="button" id="clearAnchors">Clear points</button><button class="button" id="cancelModal">Cancel</button><button class="button primary" id="applyAnchors" ' +
      (pairs === 3 ? "" : "disabled") +
      ">Use manual alignment</button></div>";
    $("closeModal").addEventListener("click", closeModal);
    $("cancelModal").addEventListener("click", closeModal);
    $("clearAnchors").addEventListener("click", () => {
      state.anchors = [];
      state.modal.pending = null;
      renderAnchorModal();
    });
    $("anchorA").addEventListener("click", (e) => {
      if (m.pending || state.anchors.length >= 3) return;
      m.pending = normalisedPoint(e.currentTarget, e);
      renderAnchorModal();
    });
    $("anchorB").addEventListener("click", (e) => {
      if (!m.pending || state.anchors.length >= 3) return;
      state.anchors.push({
        a: m.pending,
        b: normalisedPoint(e.currentTarget, e),
      });
      m.pending = null;
      renderAnchorModal();
    });
    $("applyAnchors").addEventListener("click", () => {
      state.alignment = "manual";
      activateAlign("manual");
      closeModal();
    });
  }
  function normalisedPoint(el, event) {
    const r = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (event.clientY - r.top) / r.height)),
    };
  }
  function closeModal() {
    state.modal = null;
    $("modal").classList.remove("show");
    $("modalContent").innerHTML = "";
  }
  $("anchors").addEventListener("click", openAnchors);

  async function openWindow() {
    if (!state.A) return;
    state.modal = {
      type: "window",
      preview: null,
      draft: state.roi ? { ...state.roi } : null,
      start: null,
    };
    $("modal").classList.add("show");
    $("modalContent").innerHTML =
      '<div class="modal-head"><div><h2>Select compare window</h2><p>Drag over the drawing area you want to compare. Areas outside this window, such as a title block, are ignored.</p></div></div><div class="modal-body"><div class="notice warn">Loading the first sheet preview…</div></div>';
    try {
      state.modal.preview = (
        await renderPage(state.A.pdf, 1, 1500)
      ).canvas.toDataURL("image/jpeg", 0.92);
      renderWindowModal();
    } catch (err) {
      $("modalContent").querySelector(".modal-body").innerHTML =
        '<div class="notice warn">Could not render a preview: ' +
        escape(err.message || err) +
        "</div>";
    }
  }

  // Keep the drag surface live while it moves; replacing the modal on every pointer event
  // loses pointer capture and makes a comparison window impossible to draw precisely.
  function renderWindowModal() {
    const m = state.modal,
      d = m.draft,
      box = d
        ? '<i class="roi-draft" style="left:' +
          d.x * 100 +
          "%;top:" +
          d.y * 100 +
          "%;width:" +
          d.w * 100 +
          "%;height:" +
          d.h * 100 +
          '%"></i>'
        : "";
    $("modalContent").innerHTML =
      '<div class="modal-head"><div><h2>Select compare window</h2><p>Drag over the sheet. The same relative window is used for every selected page.</p></div><span class="spacer"></span><button class="button" id="closeModal">Close</button></div><div class="modal-body"><div class="align-pane" id="roiPane"><img src="' +
      m.preview +
      '">' +
      box +
      '</div></div><div class="modal-foot"><button class="button" id="clearWindow">Compare full sheets</button><span class="spacer"></span><button class="button" id="cancelModal">Cancel</button><button class="button primary" id="applyWindow" ' +
      (d && d.w > 0.01 && d.h > 0.01 ? "" : "disabled") +
      ">Use compare window</button></div>";
    $("closeModal").addEventListener("click", closeModal);
    $("cancelModal").addEventListener("click", closeModal);
    $("clearWindow").addEventListener("click", () => {
      state.roi = null;
      closeModal();
    });
    const pane = $("roiPane");
    let start = null;
    const draw = () => {
      let node = pane.querySelector(".roi-draft");
      if (!node) {
        node = document.createElement("i");
        node.className = "roi-draft";
        pane.appendChild(node);
      }
      const r = m.draft;
      node.style.left = r.x * 100 + "%";
      node.style.top = r.y * 100 + "%";
      node.style.width = r.w * 100 + "%";
      node.style.height = r.h * 100 + "%";
      $("applyWindow").disabled = !(r.w > 0.01 && r.h > 0.01);
    };
    pane.addEventListener("pointerdown", (e) => {
      start = normalisedPoint(pane, e);
      pane.setPointerCapture(e.pointerId);
    });
    pane.addEventListener("pointermove", (e) => {
      if (!start) return;
      const end = normalisedPoint(pane, e);
      m.draft = {
        x: Math.min(start.x, end.x),
        y: Math.min(start.y, end.y),
        w: Math.abs(end.x - start.x),
        h: Math.abs(end.y - start.y),
      };
      draw();
    });
    pane.addEventListener("pointerup", () => {
      start = null;
    });
    $("applyWindow").addEventListener("click", () => {
      state.roi = m.draft;
      closeModal();
    });
  }
  $("windowBtn").addEventListener("click", openWindow);

  function activateAlign(v) {
    state.alignment = v;
    for (const b of $("alignment").querySelectorAll("button"))
      b.classList.toggle("active", b.dataset.align === v);
  }
  setSegment("alignment", "active", "data-align", (v) => {
    activateAlign(v);
    if (v === "manual" && state.anchors.length !== 3) openAnchors();
  });
  setSegment("quality", "active", "data-quality", (v) => {
    state.quality = v;
  });
  setSegment("view", "active", "data-view", (v) => {
    state.view = v;
    if (state.results) renderResults();
  });
  $("sensitivity").addEventListener("input", (e) => {
    $("sensitivityValue").textContent = e.target.value;
  });

  $("results").addEventListener("click", (e) => {
    if (!e.target.classList.contains("drawing")) return;
    $("lightImage").src = e.target.src;
    $("lightImage").classList.remove("full");
    $("lightbox").classList.add("show");
  });
  $("lightImage").addEventListener("click", (e) => {
    e.stopPropagation();
    e.currentTarget.classList.toggle("full");
  });
  $("lightbox").addEventListener("click", () => {
    $("lightbox").classList.remove("show");
    $("lightImage").src = "";
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal();
      $("lightbox").classList.remove("show");
      $("lightImage").src = "";
    }
  });

  $("exportPdf").addEventListener("click", () => {
    if (!state.results || !window.jspdf) return;
    const { jsPDF } = window.jspdf;
    let doc = null;
    for (const item of state.results) {
      const orientation = item.w > item.h ? "l" : "p";
      if (!doc)
        doc = new jsPDF({
          orientation,
          unit: "px",
          format: [item.w, item.h],
          hotfixes: ["px_scaling"],
        });
      else doc.addPage([item.w, item.h], orientation);
      const image =
        state.view === "overlay" && item.imgOverlay
          ? item.imgOverlay
          : item.imgMarked || item.imgA;
      if (image) doc.addImage(image, "JPEG", 0, 0, item.w, item.h);
      if (item.status === "removed") {
        doc.setFontSize(24);
        doc.setTextColor(201, 37, 45);
        doc.text(
          "Sheet " + item.page + " was removed",
          item.w / 2,
          item.h / 2,
          { align: "center" },
        );
      }
    }
    doc.save(
      (state.B.file.name || "drawing").replace(/\.pdf$/i, "") +
        "-redline-review.pdf",
    );
  });
  $("startSample").onclick = () => $("demo").click();
  $("workspace").inert = false;
  $("startup").hidden = true;
  ready();
})().catch((err) => {
  console.error(err);
  document.getElementById("startup").textContent =
    "PDF tools unavailable. Open the offline build in a current browser.";
});
