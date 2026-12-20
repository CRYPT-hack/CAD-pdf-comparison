"use strict";
// A PDF text run is indivisible. Never guess which characters to keep if a
// selection clips a word. Flag edge cases and leave them for a reviewer.
function readRegisterField(runs, region) {
  const parts = [];
  let clipped = false;
  for (const t of runs) {
    if (
      !t.s ||
      t.r <= region.x ||
      t.l >= region.x + region.w ||
      t.b <= region.y ||
      t.t >= region.y + region.h
    )
      continue;
    const cx = (t.l + t.r) / 2,
      cy = (t.t + t.b) / 2;
    if (
      cx < region.x ||
      cx > region.x + region.w ||
      cy < region.y ||
      cy > region.y + region.h
    ) {
      if (
        Math.min(t.r, region.x + region.w) - Math.max(t.l, region.x) >
          (t.r - t.l) * 0.12 &&
        Math.min(t.b, region.y + region.h) - Math.max(t.t, region.y) >
          (t.b - t.t) * 0.12
      )
        clipped = true;
      continue;
    }
    if (
      t.rotated ||
      t.l < region.x - 0.001 ||
      t.r > region.x + region.w + 0.001 ||
      t.t < region.y - 0.001 ||
      t.b > region.y + region.h + 0.001
    )
      clipped = true;
    parts.push(t);
  }
  const lines = [];
  for (const t of parts.sort((a, b) => a.t - b.t)) {
    const line = lines.at(-1);
    if (!line || t.t > line[0].t + (line[0].b - line[0].t) * 0.55)
      lines.push([t]);
    else line.push(t);
  }
  return {
    value: lines
      .map((line) =>
        line
          .sort((a, b) => a.l - b.l)
          .map((t) => t.s)
          .join(" "),
      )
      .join(" "),
    clipped,
  };
}
function registerIssues(rows, fields) {
  const ids = new Map(),
    isID = fields.includes(0);
  const key = (r) =>
    JSON.stringify([r.side || "", r.values[0].trim().toUpperCase()]);
  if (isID)
    for (const r of rows)
      if (r.values[0].trim()) ids.set(key(r), (ids.get(key(r)) || 0) + 1);
  return rows.map((r) => {
    const problems = [];
    if (r.error) problems.push(r.error);
    if (fields.some((k) => !r.values[k].trim())) problems.push("Missing value");
    if (isID && ids.get(key(r)) > 1) problems.push("Repeated ID");
    if (fields.some((k) => r.clipped[k] && !r.changed.has(k)))
      problems.push("Check box edge");
    if (r.different) problems.push("Check layout");
    return problems;
  });
}
// Use the printed document number and sheet ordinal together. A part number
// somewhere in the circuit is not enough to infer the identity of a sheet.
function schematicId(runs) {
  const band = runs.filter(
    (t) => !t.rotated && t.l > 0.55 && t.t > 0.66 && t.b > t.t,
  );
  const docs = band.filter((t) => /^Document Number$/i.test(t.s));
  const sheets = band.filter((t) => /^Sheet:?$/i.test(t.s));
  if (!docs.length || !sheets.length) return null;
  if (docs.length !== 1 || sheets.length !== 1) return "";
  const head = docs[0],
    sheet = sheets[0],
    height = head.b - head.t;
  if (sheet.l < head.r || sheet.t < head.b || sheet.t - head.t > 5 * height)
    return "";
  const codes = band.filter(
    (t) =>
      t.t >= head.b &&
      t.t < sheet.t &&
      t.l >= head.l - 0.01 &&
      t.r < sheet.l &&
      /^(?=.*\d)[A-Z\d][A-Z\d._-]{3,39}$/i.test(t.s),
  );
  if (codes.length !== 1) return "";
  const row = band
    .filter((t) => t.l >= sheet.r && Math.abs(t.t - sheet.t) < 0.45 * height)
    .sort((a, b) => a.l - b.l)
    .map((t) => t.s)
    .join("")
    .replace(/\s/g, "");
  const match = /^(\d{1,3})of(\d{1,3})$/i.exec(row);
  if (!match || +match[1] < 1 || +match[1] > +match[2]) return "";
  return codes[0].s + " / " + Number(match[1]);
}
// Keep overlays, register selection and the fine-detail pass in one frame.
// A sideways export is only corrected when the title block validates it.
const sheetRotations = new WeakMap();
function drawingViewport(page, scale) {
  return page.getViewport({
    scale,
    rotation: sheetRotations.get(page) ?? page.rotate,
  });
}
function orientSheet(page, content, util) {
  if (!content.items.some((t) => /^Document Number$/i.test(t.str?.trim())))
    return;
  const candidates = [];
  const text = content.items.filter((t) => t.str?.trim());
  for (const delta of [0, 90, 180, 270]) {
    const rotation = ((page.rotate || 0) + delta) % 360;
    const v = page.getViewport({ scale: 1, rotation });
    const fields = text.filter((t) => {
      const [a, b] = util.transform(v.transform, t.transform);
      return a > 0 && Math.abs(b) < 0.1 * a;
    });
    if (fields.length < 8 || fields.length * 2 <= text.length) continue;
    const id = schematicId(registerRuns(page, content, util, v).runs);
    if (id) candidates.push(rotation);
  }
  if (candidates.length === 1) sheetRotations.set(page, candidates[0]);
}
function registerRuns(page, content, util, v = drawingViewport(page, 1)) {
  const output = [];
  const printed = new Map();
  for (const item of content.items) {
    const s = item.str?.trim();
    if (!s) continue;
    const [a, b, c, d, x, y] = util.transform(v.transform, item.transform);
    const len = Math.hypot(a, b) || 1;
    const dx = (item.width * v.scale * a) / len,
      dy = (item.width * v.scale * b) / len;
    const xs = [x, x + dx, x + c, x + dx + c],
      ys = [y, y + dy, y + d, y + dy + d];
    // Some plotters paint a complete title block multiple times. Collapse
    // only coincident copies of the same string, never neighbouring labels.
    const key = JSON.stringify([
      s,
      Math.round(x),
      Math.round(y),
      Math.round(c),
      Math.round(d),
    ]);
    const prior = printed.get(key);
    if (
      prior &&
      Math.abs(prior.x - x) < 0.4 &&
      Math.abs(prior.y - y) < 0.4 &&
      Math.abs(prior.dx - dx) < 0.4 &&
      Math.abs(prior.dy - dy) < 0.4
    )
      continue;
    printed.set(key, { x, y, dx, dy });
    output.push({
      s,
      l: Math.min(...xs) / v.width,
      r: Math.max(...xs) / v.width,
      t: Math.min(...ys) / v.height,
      b: Math.max(...ys) / v.height,
      rotated: Math.abs(b) > 0.1 * len || a < 0,
    });
  }
  return { runs: output, aspect: v.width / v.height };
}
function registerExample() {
  const doc = new window.jspdf.jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });
  const series = [
    ["BR-101", "Base plate", "01", "MX-12"],
    ["BR-102", "Guide plate", "02", "MX-12"],
    ["BR-103", "Mounting plate", "01", "MX-18"],
    ["BR-103", "Mounting plate", "02", "MX-18"],
    ["BR-105", "Gusset plate", "", "MX-24"],
    ["BR-106", "End plate", "03", "MX-24"],
  ];
  const boxes = [
    [15, 175, 56, 15],
    [79, 175, 107, 15],
    [192, 175, 28, 15],
    [229, 175, 51, 15],
  ].map(([x, y, w, h]) => ({ x: x / 297, y: y / 210, w: w / 297, h: h / 210 }));
  series.forEach(([num, title, revision, model], i) => {
    if (i) doc.addPage("a4", "landscape");
    const text = (s, x, y, pt = 11, bold = false) =>
      doc
        .setFont("helvetica", bold ? "bold" : "normal")
        .setFontSize(pt)
        .text(s, x, y);
    const line = (x, y, x1, y1) => doc.line(x, y, x1, y1);
    doc.setTextColor(21, 49, 68).setDrawColor(32, 63, 78).setLineWidth(0.35);
    doc.rect(10, 10, 277, 190);
    line(10, 29, 287, 29);
    line(10, 163, 287, 163);
    line(10, 191, 287, 191);
    text("MILLWORK    /    FIXTURE SERIES", 17, 22, 16, true);
    text(
      "DETAIL    /    " + String(i + 1).padStart(2, "0") + "   OF   06",
      240,
      22,
      10,
      true,
    );
    const w = [110, 114, 136, 136, 150, 122][i],
      h = [68, 55, 70, 70, 78, 65][i];
    const x = 103 - w / 2,
      y = 96 - h / 2;
    doc.setLineWidth(0.65);
    if (i === 4) doc.triangle(x, y, x, y + h, x + w, y + h);
    else doc.roundedRect(x, y, w, h, 4, 4);
    const circles =
      i === 4
        ? [
            [12, 21],
            [12, h - 12],
            [w - 34, h - 12],
          ]
        : [
            [13, 12],
            [13, h - 12],
            [w - 13, h - 12],
            [w - 13, 12],
          ];
    if (i === 1 || i === 5) doc.roundedRect(75, 90, 56, 12, 6, 6);
    if (i === 2 || i === 3) doc.circle(103, 96, i === 2 ? 15 : 18);
    for (const [u, v] of circles) {
      doc.setLineWidth(0.5);
      doc.circle(x + u, y + v, 4);
      doc.setLineWidth(0.15);
      line(x + u - 7, y + v, x + u + 7, y + v);
      line(x + u, y + v - 7, x + u, y + v + 7);
    }
    doc.setLineWidth(0.2);
    line(x, y - 4, x, y - 15);
    line(x + w, y - 4, x + w, y - 15);
    line(x, y - 12, x + w, y - 12);
    for (const px of [x, x + w]) line(px - 1.4, y - 10.6, px + 1.4, y - 13.4);
    text(String(w), 100, y - 14, 9);
    text("01    /    PLAN      " + title, 17, 154, 10, true);
    line(193, 29, 193, 163);
    text("REFERENCE NOTES", 201, 47, 11, true);
    text("01    See AS-900 for fixture assembly.", 201, 61, 10);
    text("02    Dimensions in mm. Do not scale.", 201, 71, 10);
    text("03    Cross-check revisions before issue.", 201, 81, 10);
    text("DOCUMENT STATUS", 201, 125, 9, true);
    doc.setTextColor(0, 109, 112);
    text("FOR REGISTER REVIEW", 201, 135, 14, true);
    doc.setTextColor(21, 49, 68);
    for (const v of [75, 189, 225]) line(v, 163, v, 191);
    [17, 81, 194, 231].forEach((v, k) => {
      text(["DRAWING NO.", "PART NAME", "REV.", "MODEL"][k], v, 171, 9, true);
      text([num, title, revision, model][k], v, 185, 16, true);
    });
    text(
      "SYNTHETIC DRAWINGS     /     FOR TRAINING ONLY     /     NOT FOR MANUFACTURE",
      17,
      197,
      9,
    );
  });
  return {
    file: new File([doc.output("arraybuffer")], "Fixture-series.pdf", {
      type: "application/pdf",
    }),
    boxes,
  };
}

// Only write literal values. Excel must keep leading zeros, and PDF content
// must never be interpreted as a formula, hyperlink or workbook instruction.
async function writeRegisterExcel(rows) {
  const book = new window.ExcelJS.Workbook();
  const sheet = book.addWorksheet("Drawing register", {
    views: [{ state: "frozen", ySplit: 1, xSplit: 0, showGridLines: false }],
  });
  const size = rows[0].length;
  for (let col = 0; col < size; col++) {
    const width = rows.reduce(
      (m, r) => Math.max(m, String(r[col] ?? "").length),
      10,
    );
    sheet.getColumn(col + 1).width = Math.max(15, Math.min(55, width + 5));
  }
  rows.forEach((source, i) => {
    if (source.some((c) => String(c).length > 32767))
      throw Error(
        "One cell exceeds Excel's limit. Use the CSV or select a smaller box.",
      );
    const row = sheet.addRow(
      source.map((c) =>
        typeof c === "number"
          ? c
          : String(c ?? "").replace(
              /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,
              "",
            ) || null,
      ),
    );
    let lines = 1;
    source.forEach((v, j) => {
      const c = row.getCell(j + 1),
        flag = i > 0 && j === size - 1 && !!v;
      lines = Math.max(
        lines,
        Math.ceil((String(v).length + 1) / (sheet.getColumn(j + 1).width - 3)),
      );
      c.font = {
        name: "Calibri",
        size: 11,
        bold: i === 0 || flag,
        color: { argb: !i ? "FFFFFFFF" : flag ? "FF953E0C" : "FF18374A" },
      };
      c.alignment = {
        vertical: "middle",
        horizontal: j === 2 ? "center" : "left",
        wrapText: true,
        indent: j === 2 ? 0 : 1,
      };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb: !i
            ? "FF153849"
            : flag
              ? "FFFFECD7"
              : i % 2
                ? "FFFFFFFF"
                : "FFEAF5F5",
        },
      };
      if (typeof v === "string") c.numFmt = "@";
    });
    row.height = i === 0 ? 29 : Math.min(390, Math.max(25, 17 * lines + 5));
  });
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: rows.length, column: size },
  };
  sheet.pageSetup = {
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: "1:1",
  };
  return new Blob([await book.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
if (typeof module !== "undefined")
  module.exports = {
    readRegisterField,
    registerIssues,
    registerRuns,
    schematicId,
    orientSheet,
    drawingViewport,
  };

function installRegister({
  pdfjsLib,
  renderPage,
  loaded,
  applyIds,
  normalisedPoint,
}) {
  const $ = (id) => document.getElementById(id);
  const dlg = $("register"),
    view = $("regView"),
    status = $("regStatus");
  let docs = [],
    pages = [],
    rows = [],
    fields = [],
    names = [],
    boxes = [],
    selected = 0,
    active = 0,
    zoom = 1,
    serial = 0,
    issues = [],
    dirty = false,
    locked = false,
    start = null;
  const say = (message, warn = false) => {
    status.textContent = message;
    status.classList.toggle("warn", warn);
  };
  const download = (blob, name) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const confirmLoss = () =>
    !dirty ||
    confirm("Discard register edits? Cancel to download your register first.");
  const ownsLoaded = () =>
    docs.length && docs.every((d) => d.side && d.pdf === loaded()[d.side]?.pdf);
  const busy = (value) => {
    locked = value;
    for (const id of ["regWork", "regChoose", "regExample", "regUse"])
      $(id).inert = value;
    $("regClose").disabled = value;
  };
  dlg.oncancel = (e) => {
    if (locked) e.preventDefault();
  };
  $("regClose").onclick = () => dlg.close();
  $("openRegister").onclick = () => {
    const current = loaded();
    $("regUse").hidden = !current.A && !current.B;
    $("regApply").hidden = !ownsLoaded() || !fields.includes(0);
    if (docs.some((d) => d.side) && !ownsLoaded()) {
      say(
        "The comparison files changed. Export the prior table or use the newly loaded PDFs.",
        true,
      );
      for (const id of ["regRun", "regPage", "regZoom"]) $(id).disabled = true;
      view.replaceChildren();
      serial++;
    }
    dlg.showModal();
  };
  $("regChoose").onclick = () => $("regFiles").click();
  $("regFiles").onchange = (e) => {
    const files = Array.from(e.target.files);
    e.target.value = "";
    if (files.length) openDocs(files.map((file) => ({ file })));
  };
  $("regExample").onclick = () => {
    const sample = registerExample();
    openDocs([{ file: sample.file }], sample.boxes);
  };
  $("regUse").onclick = () =>
    openDocs(
      Object.entries(loaded())
        .filter(([, v]) => v)
        .map(([side, v]) => ({ file: v.file, pdf: v.pdf, side })),
    );
  const dispose = (list) =>
    list.forEach((d) => d.task?.destroy().catch(() => {}));
  async function openDocs(next, example) {
    if (locked || !next.length || !confirmLoss()) return;
    busy(true);
    try {
      for (const d of next) {
        if (d.pdf) continue;
        say("Reading " + d.file.name + "…");
        d.task = pdfjsLib.getDocument({
          data: await d.file.arrayBuffer(),
          isEvalSupported: false,
          useSystemFonts: true,
          stopAtErrors: true,
        });
        d.pdf = await d.task.promise;
      }
      const nextPages = next.flatMap((d) =>
        Array.from({ length: d.pdf.numPages }, (_, i) => ({ d, page: i + 1 })),
      );
      if (!nextPages.length) throw Error("No pages");
      serial++;
      dispose(docs);
      docs = next;
      pages = nextPages;
      fields = [];
      boxes = example || [null, null, null, null];
      rows = [];
      dirty = false;
      zoom = 1;
      names = example
        ? ["Drawing no.", "Part name", "Revision", "Model"]
        : ["Drawing no.", "Title", "Revision", "Issue date"];
      $("regZoom").textContent = "Zoom in";
      $("regPage").replaceChildren();
      for (const [i, { d, page }] of pages.entries())
        $("regPage").add(
          new Option(
            (d.side ? d.side + " · " : "") + d.file.name + " · p" + page,
            i,
          ),
        );
      $("regWork").hidden = false;
      $("regOut").hidden = true;
      $("regSource").hidden = !example;
      for (const id of ["regRun", "regPage", "regZoom"]) $(id).disabled = false;
      pick(0);
      say(
        example
          ? "Synthetic set with two editions of BR-103 and a missing revision. Inspect the highlighted rows."
          : "Choose the field boxes once for this layout. Start a new batch for different layouts.",
      );
      await preview(0);
      if (example) await extract();
    } catch (err) {
      if (docs !== next) dispose(next);
      say(
        "Could not load the set. Check for damaged or locked files. " +
          err.message,
        true,
      );
    } finally {
      busy(false);
    }
  }
  $("regSource").onclick = () => download(docs[0].file, docs[0].file.name);
  function draw() {
    view.querySelectorAll(".regBox").forEach((el) => el.remove());
    boxes.forEach((b, i) => {
      if (!b) return;
      const el = document.createElement("i");
      el.className = "regBox" + (i === selected ? " picked" : "");
      Object.assign(el.style, {
        left: b.x * 100 + "%",
        top: b.y * 100 + "%",
        width: b.w * 100 + "%",
        height: b.h * 100 + "%",
      });
      view.append(el);
    });
  }
  function pick(i) {
    selected = i;
    $("regFields").replaceChildren();
    names.forEach((n, j) => {
      const b = document.createElement("button");
      b.className = "button";
      b.textContent = (boxes[j] ? "✓ " : "") + (n || "Field " + (j + 1));
      b.setAttribute("aria-pressed", i === j);
      b.onclick = () => pick(j);
      $("regFields").append(b);
    });
    $("regName").value = names[i];
    $("regRun").disabled =
      !boxes.some(Boolean) || (docs.some((d) => d.side) && !ownsLoaded());
    draw();
  }
  function invalidate() {
    if (!confirmLoss()) return false;
    dirty = false;
    rows = [];
    fields = [];
    $("regOut").hidden = true;
    say("Selection updated. Read all pages to generate the table.");
    return true;
  }
  $("regName").onchange = (e) => {
    const name = e.target.value.trim();
    if (
      !name ||
      names.some(
        (n, i) => i !== selected && n.toLowerCase() === name.toLowerCase(),
      )
    ) {
      say("Give each field a different name.", true);
      e.target.value = names[selected];
      return;
    }
    names[selected] = name;
    pick(selected);
    if (rows.length) grid();
  };
  $("regClear").onclick = () => {
    if (invalidate()) {
      boxes[selected] = null;
      pick(selected);
    }
  };
  function sizePreview() {
    view.style.width = 100 * zoom + "%";
    const stage = $("regStage");
    const b = boxes[selected] || boxes.find(Boolean);
    stage.scrollLeft = b
      ? (b.x + b.w / 2) * view.clientWidth - stage.clientWidth / 2
      : 0;
    stage.scrollTop = b
      ? (b.y + b.h / 2) * view.clientHeight - stage.clientHeight / 2
      : 0;
  }
  async function preview(i) {
    const ticket = ++serial;
    active = i;
    $("regPage").value = String(i);
    const { d, page } = pages[i];
    view.replaceChildren();
    $("regGrid")
      .querySelectorAll("tbody tr")
      .forEach((tr, j) => tr.classList.toggle("active", i === j));
    try {
      const { canvas } = await renderPage(d.pdf, page, 2400);
      if (ticket !== serial) return;
      view.replaceChildren(canvas);
      draw();
      sizePreview();
    } catch (err) {
      if (ticket === serial)
        say("Preview unavailable. Check the source page separately.", true);
    }
  }
  $("regPage").onchange = (e) => preview(Number(e.target.value));
  $("regZoom").onclick = () => {
    zoom = zoom === 1 ? 2 : 1;
    $("regZoom").textContent = zoom === 1 ? "Zoom in" : "Fit width";
    sizePreview();
  };
  view.onpointerdown = (e) => {
    if (locked || e.button !== 0 || !view.querySelector("canvas")) return;
    start = {
      ...normalisedPoint(view, e),
      old: boxes[selected],
      pointer: e.pointerId,
    };
    view.setPointerCapture(e.pointerId);
  };
  view.onpointermove = (e) => {
    if (!start || e.pointerId !== start.pointer) return;
    const q = normalisedPoint(view, e);
    boxes[selected] = {
      x: Math.min(start.x, q.x),
      y: Math.min(start.y, q.y),
      w: Math.abs(q.x - start.x),
      h: Math.abs(q.y - start.y),
    };
    draw();
  };
  view.onpointercancel = () => {
    if (start) {
      boxes[selected] = start.old;
      start = null;
      draw();
    }
  };
  view.onpointerup = (e) => {
    if (!start || e.pointerId !== start.pointer) return;
    const old = start.old;
    start = null;
    const b = boxes[selected];
    if (b === old || !b || b.w < 0.002 || b.h < 0.002 || !invalidate())
      boxes[selected] = old;
    pick(selected);
  };
  async function extract() {
    const keys = boxes.map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
    const next = [];
    let aspect;
    for (const [i, { d, page }] of pages.entries()) {
      say("Reading " + (i + 1) + " of " + pages.length + " pages…");
      if (i % 5 === 0) await new Promise((r) => setTimeout(r, 0));
      const row = {
        side: d.side || "",
        name: d.file.name,
        page,
        values: ["", "", "", ""],
        clipped: [],
        changed: new Set(),
      };
      try {
        const p = await d.pdf.getPage(page);
        const data = registerRuns(p, await p.getTextContent(), pdfjsLib.Util);
        if (i === active) aspect = data.aspect;
        row.aspect = data.aspect;
        if (!data.runs.length) row.error = "No selectable text";
        for (const k of keys) {
          const part = readRegisterField(data.runs, boxes[k]);
          row.values[k] = part.value;
          row.clipped[k] = part.clipped;
        }
      } catch {
        row.error = "Text read failed";
      }
      next.push(row);
    }
    for (const row of next)
      row.different = !!(
        aspect &&
        row.aspect &&
        Math.abs(row.aspect / aspect - 1) > 0.015
      );
    fields = keys;
    rows = next;
    dirty = false;
    $("regFilter").checked = false;
    grid();
    say(
      "Review every row against the source. Select a page to inspect it and edit cells directly. Exports include all rows.",
    );
  }
  $("regRun").onclick = async () => {
    if (locked || !confirmLoss()) return;
    busy(true);
    try {
      await extract();
    } catch (err) {
      say(err.message, true);
    } finally {
      busy(false);
    }
  };
  function refresh() {
    issues = registerIssues(rows, fields);
    const total = issues.filter((r) => r.length).length;
    $("regCount").textContent = rows.length + " pages · " + total + " flagged";
    const trs = $("regGrid").querySelectorAll("tbody tr");
    rows.forEach((r, i) => {
      const tr = trs[i],
        last = tr.lastElementChild;
      tr.hidden =
        $("regFilter").checked &&
        issues[i].length === 0 &&
        !tr.contains(document.activeElement);
      last.className = issues[i].length ? "error" : "";
      last.textContent =
        issues[i].join(" · ") || (r.changed.size ? "Edited" : "—");
      tr.querySelectorAll("input").forEach((inp, j) =>
        inp.classList.toggle("blank", !r.values[fields[j]].trim()),
      );
    });
    $("regApply").hidden = !ownsLoaded() || !fields.includes(0);
    $("regApply").disabled = rows.some(
      (r, i) => !r.values[0].trim() || issues[i].includes("Repeated ID"),
    );
  }
  $("regFilter").onchange = refresh;
  function headers() {
    return [
      "Set",
      "File",
      "Page",
      ...fields.map((k) => names[k]),
      "Edited fields",
      "Exceptions",
    ];
  }
  function grid() {
    $("regOut").hidden = false;
    const table = document.createElement("table");
    const th = table.createTHead().insertRow();
    ["Page", "Source", ...fields.map((k) => names[k]), "Check"].forEach((t) => {
      const el = document.createElement("th");
      el.textContent = t;
      th.append(el);
    });
    const body = table.createTBody();
    rows.forEach((r, i) => {
      const tr = body.insertRow();
      tr.classList.toggle("active", i === active);
      const b = document.createElement("button");
      b.className = "button";
      b.textContent = r.side + r.page + " ↗";
      b.onclick = () => preview(i);
      tr.insertCell().append(b);
      tr.insertCell().textContent = r.name;
      for (const k of fields) {
        const inp = document.createElement("input");
        inp.value = r.values[k];
        inp.setAttribute("aria-label", "Row " + (i + 1) + " " + names[k]);
        inp.oninput = () => {
          r.values[k] = inp.value;
          r.changed.add(k);
          dirty = true;
          refresh();
        };
        inp.onfocus = () => {
          if (active !== i) preview(i);
          pick(k);
          sizePreview();
        };
        inp.onblur = () => {
          if ($("regFilter").checked)
            setTimeout(() => {
              if (rows.length) refresh();
            }, 0);
        };
        tr.insertCell().append(inp);
      }
      tr.insertCell();
    });
    $("regGrid").replaceChildren(table);
    refresh();
    sizePreview();
  }
  function records() {
    return [
      headers(),
      ...rows.map((r, i) => [
        r.side || "Batch",
        r.name,
        r.page,
        ...fields.map((k) => r.values[k]),
        [...r.changed].map((k) => names[k]).join(", "),
        issues[i].join(" | "),
      ]),
    ];
  }
  $("regCsv").onclick = () =>
    download(
      new Blob(
        [
          "\uFEFF" +
            records()
              .map((r) => r.map(csvEscape).join(","))
              .join("\r\n"),
        ],
        { type: "text/csv;charset=utf-8" },
      ),
      "Drawing-register.csv",
    );
  $("regExcel").onclick = async () => {
    busy(true);
    try {
      download(await writeRegisterExcel(records()), "Drawing-register.xlsx");
    } catch (err) {
      say("Excel export failed. " + err.message, true);
    } finally {
      busy(false);
    }
  };
  $("regApply").onclick = () => {
    if (!ownsLoaded() || !fields.includes(0)) return;
    if (
      !confirm(
        "Use the first field as the sheet ID for these PDFs? This resets the current page pairings.",
      )
    )
      return;
    const ids = {};
    for (const r of rows)
      (ids[r.side] ??= []).push(r.values[0].trim().toUpperCase());
    if (applyIds(ids)) dlg.close();
  };
}
