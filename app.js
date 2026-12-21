(async () => {
  "use strict";

  const pdfjsLib =
    await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.min.mjs");
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.worker.min.mjs";
  // WebKitGTK file origins can stall during the PDF.js module worker handshake.
  // Preload the bundled handler so PDF.js uses its loopback port in the desktop view.
  if (
    window.webkit?.messageHandlers?.redline ||
    (/AppleWebKit/.test(navigator.userAgent) &&
      !/Chrome|Chromium/.test(navigator.userAgent))
  )
    await import(pdfjsLib.GlobalWorkerOptions.workerSrc);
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

  const ribbon = installRibbon({ $, state, changeLocations, navigate });
  const desk = installDesk({
    $,
    state,
    ribbon,
    changeLocations,
    renderPage,
    pdfjsLib,
  });
  const ink = installMarkups({ $, state, ribbon, pdfjsLib });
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
  async function sheetIds(pdf) {
    const labels = await pdf.getPageLabels().catch(() => null),
      ids = [];
    for (let page = 1; page <= pdf.numPages; page++) {
      let id = drawingId(labels?.[page - 1], []);
      try {
        const pdfPage = await pdf.getPage(page);
        const content = await pdfPage.getTextContent();
        orientSheet(pdfPage, content, pdfjsLib.Util);
        const runs = registerRuns(pdfPage, content, pdfjsLib.Util).runs;
        if (!id)
          id =
            schematicId(runs) ??
            indexedSheetId(runs) ??
            drawingId(
              "",
              content.items.map((t) => t.str),
            );
      } catch {
        // Retain a valid PDF page label even if text extraction failed.
      }
      ids.push(id);
    }
    return ids;
  }
  function sourceName(row) {
    const side = (k, p, id) =>
      p ? k + p + (id ? " " + id : "") : k + " absent";
    return (
      side("A", row.pageA, row.idA) + " / " + side("B", row.pageB, row.idB)
    );
  }
  function plan(order = false) {
    if (!state.A || !state.B) {
      $("pairing").hidden = true;
      return;
    }
    const A = state.A.ids,
      B = state.B.ids;
    state.mode = order ? "Page order" : "Sheet ID";
    state.auto = suggestPairs(A, B);
    state.map = suggestPairs(A, B, order);
    state.anchors = [];
    if (state.alignment === "manual") activateAlign("auto");
    $("pages").value = "All";
    $("pairing").hidden = false;
    $("pairing").open = Math.max(A.length, B.length) > 1 || A[0] !== B[0];
    drawMap();
  }
  function drawMap() {
    const A = state.A.ids,
      B = state.B.ids;
    state.pairs = mappedSheets(A, B, state.map);
    const matched = state.map.filter(Boolean).length;
    const removed = A.length - matched,
      added = B.length - matched;
    const shifted = state.pairs.filter(
      (r) => r.pageA && r.pageB && r.pageA !== r.pageB,
    ).length;
    const uncertain = state.pairs.some(
      (r) => !r.pageA || !r.pageB || state.auto[r.pageA - 1] !== r.pageB,
    );
    $("mapSummary").textContent =
      state.mode +
      "   /   " +
      matched +
      " paired · " +
      shifted +
      " moved · " +
      removed +
      " A only · " +
      added +
      " B only";
    $("mapNote").textContent = uncertain
      ? "Check unmatched pages and inferred IDs. Each unpaired page is counted as added or removed."
      : "Verify the suggested matches before comparing.";
    $("mapSummary").classList.toggle("warnMap", uncertain);
    $("acceptMap").hidden = !(
      uncertain &&
      (Math.max(A.length, B.length) > 1 ||
        !matched ||
        (A[0] && B[0] && A[0] !== B[0]))
    );
    $("checkedMap").checked = false;
    $("byOrder").classList.toggle("chosen", state.mode === "Page order");
    $("byId").classList.toggle("chosen", state.mode === "Sheet ID");
    const root = $("mapping");
    $("stale").hidden = !state.results;
    root.replaceChildren();
    const title = (k, p, id) =>
      p ? k + p + "   ·   " + (id || "No unique ID") : "—";
    state.pairs.forEach((r, i) => {
      const row = document.createElement("div");
      for (const value of [String(i + 1), title("A", r.pageA, r.idA)]) {
        const col = document.createElement("span");
        col.textContent = value;
        row.append(col);
      }
      if (r.pageA) {
        const pick = document.createElement("select");
        pick.setAttribute(
          "aria-label",
          "Match A" + r.pageA + " to revised page",
        );
        pick.add(new Option("Unpaired — removed", ""));
        // Avoid building a full A×B grid of options for a large drawing set.
        function expand() {
          const selected = pick.value;
          pick.length = 1;
          B.forEach((id, j) =>
            pick.add(new Option(title("B", j + 1, id), String(j + 1))),
          );
          pick.value = selected;
          pick.removeEventListener("focus", expand);
          pick.removeEventListener("pointerdown", expand);
        }
        if (B.length <= 80) expand();
        else {
          if (r.pageB)
            pick.add(new Option(title("B", r.pageB, r.idB), String(r.pageB)));
          pick.addEventListener("focus", expand);
          pick.addEventListener("pointerdown", expand);
        }
        pick.value = r.pageB || "";
        pick.onchange = () => {
          state.map = switchPair(state.map, i, Number(pick.value) || null);
          state.mode = "Manual pairs";
          state.anchors = [];
          $("pages").value = "All";
          if (state.alignment === "manual") activateAlign("auto");
          drawMap();
        };
        row.append(pick);
      } else {
        const col = document.createElement("span");
        col.textContent = title("B", r.pageB, r.idB);
        row.append(col);
      }
      const status = document.createElement("b");
      status.textContent = !r.pageA
        ? "B only"
        : !r.pageB
          ? "A only"
          : state.auto[i] !== r.pageB
            ? "Verify"
            : r.pageA === r.pageB
              ? "Matched"
              : "Moved";
      row.append(status);
      root.append(row);
    });
    $("anchors").disabled = !matched;
    $("readDimension").disabled = !matched;
  }
  $("byOrder").onclick = () => plan(true);
  $("byId").onclick = () => plan(false);
  function firstPair() {
    return state.pairs?.find((row) => row.pageA && row.pageB);
  }
  function saveRows(rows, suffix) {
    const blob = new Blob(
      ["\uFEFF", rows.map((row) => row.map(csvEscape).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download =
      state.B.file.name.replace(/\.pdf$/i, "") + "-" + suffix + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  function refreshIssues() {
    const n = issueGroups(state.results).length;
    $("issues").disabled = !n;
    $("issuePrint").disabled = !n;
    $("issues").querySelector("span").textContent = "Issue CSV (" + n + ")";
  }
  $("issues").onclick = () => {
    const rows = [
      [
        "Previous PDF",
        "Revised PDF",
        "Row",
        "A page",
        "A ID",
        "B page",
        "B ID",
        "Issue",
        "Regions",
        "Decisions",
        "Review notes",
      ],
    ];
    for (const g of issueGroups(state.results)) {
      const r = g.item;
      rows.push([
        state.A.file.name,
        state.B.file.name,
        r.page,
        r.pageA,
        r.idA,
        r.pageB,
        r.idB,
        g.ref,
        g.regions.join(" | "),
        [...g.decisions].join(" | "),
        [...g.notes].join(" | "),
      ]);
    }
    saveRows(rows, "issues");
  };
  for (const type of REVIEW_TYPES) $("reviewType").add(new Option(type, type));
  $("reviewType").onchange = (e) => {
    const active = changeLocations()[state.currentChange];
    if (!active || state.busy) return;
    active.box.reviewType = e.target.value;
    ribbon.update();
  };
  $("issueRef").oninput = (e) => {
    changeLocations()[state.currentChange].box.ref = e.target.value;
    refreshIssues();
  };

  function ready() {
    // Leave the previous review intact on a failed upload, but prevent edits while replacing it.
    for (const id of [
      "setup",
      "queue",
      "quickOpen",
      "quickSave",
      "summary",
      "stage",
      "review",
      "results",
      "projects",
    ])
      $(id).inert = state.busy;
    $("demo").disabled = state.busy;
    const ok = state.A && state.B && !state.busy;
    $("compare").disabled = !ok;
    $("anchors").disabled = !ok || !firstPair();
    $("windowBtn").disabled = !ok;
    $("readDimension").disabled = !ok || !firstPair();
    ribbon.enable();
    desk.refresh();
  }
  function clearResults() {
    ink.reset();
    ribbon.reset();
    $("stale").hidden = true;
    $("review").hidden = true;
    $("crops").replaceChildren();
    $("paper").replaceChildren();
    $("sessionStatus").textContent = !$("projects").hidden
      ? "Use Project library above to save both PDFs and decisions. Exported notes are unencrypted."
      : "Save a local checkpoint before closing. To restore, repeat the same comparison first.";
    state.results = null;
    state.runConfig = null;
    $("projectStatus").textContent = "";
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
    for (const b of $(id).querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(b.classList.contains("active")));
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("button[" + attribute + "]");
      if (!b) return;
      for (const x of $(id).querySelectorAll("button")) {
        x.classList.toggle("active", x === b);
        x.setAttribute("aria-pressed", String(x === b));
      }
      callback(b.getAttribute(attribute));
    });
  }

  function allowClear() {
    return (
      (!ink.hasWork() &&
        !changeLocations().some(
          ({ box }) =>
            box.ref ||
            box.note ||
            box.reviewType ||
            box.estimateLine ||
            (box.impact && box.impact !== "Pending") ||
            (box.decision && box.decision !== "Unreviewed"),
        )) ||
      confirm(
        "Discard markups, calibration and review notes? Cancel to export first.",
      )
    );
  }
  const photoSubject = "Readline Review raster import";
  // Flatten only the displayed pixels into the same offline PDF pipeline.
  // Camera metadata, filenames aside, is never embedded in the project PDF.
  async function drawingFile(source) {
    if (
      !/^image\/(jpeg|png)$/i.test(source.type) &&
      !/\.(png|jpe?g)$/i.test(source.name)
    )
      return source;
    const magic = new Uint8Array(await source.slice(0, 4).arrayBuffer());
    if (
      !(magic[0] === 255 && magic[1] === 216 && magic[2] === 255) &&
      !(
        magic[0] === 137 &&
        magic[1] === 80 &&
        magic[2] === 78 &&
        magic[3] === 71
      )
    )
      throw new Error("Invalid photo");
    const url = URL.createObjectURL(source),
      img = new Image(),
      canvas = document.createElement("canvas");
    try {
      img.src = url;
      await img.decode();
      const w = img.naturalWidth,
        h = img.naturalHeight;
      const scale = Math.min(
        1,
        6000 / Math.max(w, h),
        Math.sqrt(MAX_PIXELS / (w * h)),
      );
      const width = (canvas.width = Math.round(scale * w)),
        height = (canvas.height = Math.round(scale * h));
      if (Math.min(width, height) < 40) throw new Error("Photo too small");
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.97),
      );
      if (!blob) throw new Error("Photo conversion failed");
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const doc = new window.jspdf.jsPDF({
        unit: "pt",
        format: [width / 2, height / 2],
        orientation: width > height ? "landscape" : "portrait",
      });
      // Reopening an identical photo should not change the review fingerprint.
      if (window.crypto?.subtle) {
        const digest = new Uint8Array(
          await crypto.subtle.digest("SHA-256", bytes),
        );
        doc.setFileId(
          Array.from(digest.slice(0, 16), (b) =>
            b.toString(16).padStart(2, "0"),
          ).join(""),
        );
        doc.setCreationDate("D:20000101000000+00'00'");
      }
      doc.setProperties({ subject: photoSubject });
      doc.addImage(bytes, "JPEG", 0, 0, width / 2, height / 2);
      return new File([doc.output("arraybuffer")], source.name + ".pdf", {
        type: "application/pdf",
      });
    } finally {
      URL.revokeObjectURL(url);
      canvas.width = canvas.height = 0;
    }
  }
  async function loadFiles(files, demo = false) {
    if (state.busy || !allowClear()) return;
    const pending = {};
    $("status").classList.add("show");
    updateStatus(0, 1, "Reading drawing numbers…");
    state.busy = true;
    ready();
    try {
      for (const [key, source] of Object.entries(files)) {
        const file = await drawingFile(source);
        const task = pdfjsLib.getDocument({
          data: await file.arrayBuffer(),
          isEvalSupported: false,
          useSystemFonts: true,
          stopAtErrors: true,
        });
        pending[key] = { task, file };
        const pdf = await task.promise;
        Object.assign(pending[key], {
          pdf,
          photo:
            file !== source ||
            (/\.(?:png|jpe?g)\.pdf$/i.test(file.name) &&
              (await pdf.getMetadata().catch(() => null))?.info?.Subject ===
                photoSubject),
          pages: pdf.numPages,
          ids: await sheetIds(pdf),
        });
      }
      // Starting a real job after the tutorial must never pair a customer
      // drawing with the other half of the bundled example.
      if (state.sample && !demo) {
        for (const side of ["A", "B"])
          if (!pending[side]) {
            state[side]?.task.destroy().catch(console.warn);
            state[side] = null;
            $("info" + side).textContent = "PDF, JPG or PNG";
          }
      }
      state.sample = demo;
      if (state.results) $("projectName").value = "";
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
          ? "Verify the sheet pairs above, then select Compare drawings."
          : "Load the other drawing revision to begin.") +
        "</div>";
      plan(
        state.A &&
          state.B &&
          ((state.A.pages === 1 &&
            state.B.pages === 1 &&
            (!state.A.ids[0] ||
              !state.B.ids[0] ||
              state.A.ids[0] !== state.B.ids[0])) ||
            ![...state.A.ids, ...state.B.ids].some(Boolean)),
      );
      state.roi = null;
      state.anchors = [];
      $("pages").value = "All";
      if (state.alignment === "manual") activateAlign("auto");
    } catch (err) {
      for (const v of Object.values(pending))
        v.task.destroy().catch(console.warn);
      console.error(err);
      alert(
        "Could not open the drawing. Choose an unlocked PDF or a valid JPEG or PNG drawing.",
      );
      return;
    } finally {
      $("status").classList.remove("show");
      state.busy = false;
      ready();
    }
    if (state.A && state.B && !demo) ribbon.select("compare");
    if (demo) {
      activateAlign("page");
      document.querySelector('[data-quality="standard"]').click();
      $("sensitivity").value = "6";
      $("sensitivityValue").textContent = "6";
      await compare();
    }
    return true;
  }
  function sample(revised) {
    const doc = new window.jspdf.jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });
    // Regenerating the sample should preserve the file hashes in saved reviews.
    doc.setFileId(
      revised
        ? "0000000000000000000000000000000B"
        : "0000000000000000000000000000000A",
    );
    doc.setCreationDate("D:20261218000000+00'00'");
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
    loadFiles({ A: workshopSheet(false), B: workshopSheet(true) }, true);
  $("legacyDemo").onclick = () => {
    $("deskHelp").close();
    loadFiles({ A: sample(false), B: sample(true) }, true);
  };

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
      base = drawingViewport(page, 1);
    let scale = target / base.width;
    if (base.width * base.height * scale * scale > MAX_PIXELS)
      scale = Math.sqrt(MAX_PIXELS / (base.width * base.height));
    const viewport = drawingViewport(page, scale),
      canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return {
      canvas,
      scale,
      page,
      turn: (viewport.rotation - page.rotate + 360) % 360,
      pageWidth: base.width,
      pageHeight: base.height,
    };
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
  function inkMask(p, w, h, ignoreColour, paperCut) {
    const out = new Uint8Array(w * h),
      coloured = new Uint8Array(w * h),
      cut = paperCut ?? 186 + +$("sensitivity").value * 5;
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
      !stampKind(s) &&
      !dimensionField(s) &&
      !componentValue(s) &&
      !/^(?:REV(?:ISION)?[.:]|FILE:|KICAD E\.D\.A\.)/i.test(s) &&
      s.split(/\s+/).length <= 5 &&
      s.length >= 2 &&
      s.length <= 52 &&
      /[A-Z]/.test(s) &&
      /\d/.test(s) &&
      !/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(s)
    );
  }
  async function textItems(pdf, pageNo, render) {
    const page = await pdf.getPage(pageNo);
    try {
      const content = await page.getTextContent();
      return registerRuns(page, content, pdfjsLib.Util)
        .runs.filter(
          (r) =>
            r.s.length <= 80 ||
            (r.s.length <= 320 && /\b(?:ASTM|ISO|AASHTO)\b/i.test(r.s)),
        )
        .map((r) => ({
          text: r.s.replace(/\s+/g, " ").trim(),
          x: r.l * render.canvas.width,
          y: r.t * render.canvas.height,
          w: (r.r - r.l) * render.canvas.width,
          h: (r.b - r.t) * render.canvas.height,
        }));
    } catch (_) {
      return [];
    }
  }
  function hits(changes, x, y, w, h) {
    return changes.some(
      (b) => x + w >= b.x && x <= b.x + b.w && y + h >= b.y && y <= b.y + b.h,
    );
  }
  function tagChanges(a, movedB, changes) {
    const used = new Uint8Array(a.length),
      add = [],
      remove = [];
    for (const t of movedB) {
      if (!hits(changes, t.x, t.y, t.w, t.h)) continue;
      let found = -1,
        best = 1e9;
      for (let i = 0; i < a.length; i++) {
        if (
          used[i] ||
          a[i].text !== t.text ||
          !hits(changes, a[i].x, a[i].y, a[i].w, a[i].h)
        )
          continue;
        const d = Math.hypot(a[i].x - t.x, a[i].y - t.y);
        if (d < best) {
          best = d;
          found = i;
        }
      }
      if (found >= 0 && best < Math.max(3, t.h * 0.6)) used[found] = 1;
      else add.push(t.text);
    }
    for (let i = 0; i < a.length; i++)
      if (!used[i] && hits(changes, a[i].x, a[i].y, a[i].w, a[i].h))
        remove.push(a[i].text);
    return {
      add: add.sort(),
      remove: remove.sort(),
      available: a.length || movedB.length,
    };
  }

  // Re-render the source vectors, rather than enlarging the earlier image.
  // Never drop a region or decide its review status when detail is inconclusive.
  async function recheckFineMarks(changes, ra, rb, matrix, options) {
    if (
      matrix.optical ||
      state.quality !== "standard" ||
      options.roi ||
      options.sensitivity < 6
    )
      return;
    const candidates = changes.filter(
      (box) => box.suggestion === "Uncertain" && box.pixels < 5 && !box.drift,
    );
    if (!candidates.length || candidates.length > 12) return;
    const inv = inverse(matrix);
    for (const box of candidates) {
      const pad = 10,
        w = 2 * box.w + 2 * pad,
        h = 2 * box.h + 2 * pad;
      if (w * h > 65536) continue;
      async function render(source, m) {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const viewport = drawingViewport(source.page, 2 * source.scale);
        const transform = [
          m.a,
          m.b,
          m.c,
          m.d,
          2 * (m.e - box.x) + pad,
          2 * (m.f - box.y) + pad,
        ];
        await source.page.render({
          canvasContext: ctx,
          viewport,
          transform,
          background: "white",
        }).promise;
        return inkMask(pixels(canvas), w, h, options.ignoreMarkup);
      }
      try {
        const [a, b] = await Promise.all([
          render(ra, ident()),
          render(rb, inv),
        ]);
        const fine = compareInk(
          a,
          b,
          longLineMask(a, w, h),
          longLineMask(b, w, h),
          w,
          h,
          null,
          6,
        );
        let old = 0,
          added = 0;
        for (let y = pad; y < h - pad; y++)
          for (let x = pad; x < w - pad; x++) {
            old += fine.oldOnly[y * w + x];
            added += fine.newOnly[y * w + x];
          }
        if (old + added >= 8 && (old === 0 || added === 0)) {
          box.suggestion = old ? "Removed ink" : "Added ink";
          box.evidence =
            "2× detail check · " +
            old +
            " removed · " +
            added +
            " added pixels";
        }
      } catch {
        box.evidence += " · Detail check unavailable";
      }
    }
  }

  async function verifyScanRegions(
    boxes,
    comparison,
    w,
    h,
    ra,
    rb,
    matrix,
    options,
  ) {
    if (
      (!matrix.optical && !matrix.angle && !matrix.scanScale) ||
      options.roi ||
      options.ignoreMarkup ||
      options.sensitivity >= 8 ||
      state.quality !== "standard" ||
      !boxes.length ||
      boxes.length > 100 ||
      w * h * 4 > MAX_PIXELS
    )
      return boxes;
    const fine = async (source, m, optical) => {
      const canvas = document.createElement("canvas");
      canvas.width = 2 * w;
      canvas.height = 2 * h;
      try {
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        await source.page.render({
          canvasContext: ctx,
          viewport: drawingViewport(source.page, source.scale * 2),
          transform: [m.a, m.b, m.c, m.d, m.e * 2, m.f * 2],
          background: "white",
        }).promise;
        if (optical) rectifyCanvas(canvas, optical, 2);
        return gray(pixels(canvas), 2 * w, 2 * h, false);
      } finally {
        canvas.width = canvas.height = 0;
      }
    };
    let a, b;
    try {
      a = await fine(ra, ident());
      b = await fine(
        rb,
        matrix.optical ? ident() : inverse(matrix),
        matrix.optical,
      );
    } catch {
      return boxes;
    }
    const cut = matrix.paperCut ?? 186 + 5 * options.sensitivity;
    const keep = boxes.filter(
      (box) => !corroboratedStroke(box, comparison, w, h, a, b, cut),
    );
    matrix.matchedStrokes = boxes.length - keep.length;
    return keep;
  }
  // Combine the PDF display transform and the fitted inverse before sampling.
  // A second resize of the raster would soften only the revised side.
  function rectifyCanvas(canvas, model, k) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const out = ctx.createImageData(canvas.width, canvas.height);
    rectifyRGBA(
      pixels(canvas),
      out.data,
      canvas.width,
      canvas.height,
      model,
      k,
    );
    ctx.putImageData(out, 0, 0);
  }
  async function renderAlignedScan(source, w, h, m, supersample = false) {
    const canvas = document.createElement("canvas");
    const k = supersample ? 2 : 1;
    canvas.width = w * k;
    canvas.height = h * k;
    const inv = m.optical ? ident() : inverse(m);
    try {
      await source.page.render({
        canvasContext: canvas.getContext("2d", { willReadFrequently: true }),
        viewport: drawingViewport(source.page, source.scale * k),
        transform: [inv.a, inv.b, inv.c, inv.d, inv.e * k, inv.f * k],
        background: "white",
      }).promise;
      if (m.optical) rectifyCanvas(canvas, m.optical, k);
      if (supersample) {
        const out = document.createElement("canvas");
        out.width = w;
        out.height = h;
        out
          .getContext("2d", { willReadFrequently: true })
          .drawImage(canvas, 0, 0, w, h);
        canvas.width = canvas.height = 0;
        return out;
      }
      return canvas;
    } catch {
      canvas.width = canvas.height = 0;
      return null;
    }
  }

  async function analysePair(ra, rb, options, before, rawB) {
    const w = Math.max(ra.canvas.width, rb.canvas.width),
      h = Math.max(ra.canvas.height, rb.canvas.height),
      // A PDF hairline can snap to one full screen pixel while a photo
      // averages partial pixel coverage. Render both with the same sampling.
      matchSampling =
        options.photo &&
        state.quality === "standard" &&
        4 * w * h <= MAX_PIXELS,
      a =
        (matchSampling && (await renderAlignedScan(ra, w, h, ident(), true))) ||
        pad(ra.canvas, w, h),
      b =
        (matchSampling && (await renderAlignedScan(rb, w, h, ident(), true))) ||
        pad(rb.canvas, w, h),
      pa = pixels(a),
      pb = pixels(b),
      scan =
        options.alignment === "auto" &&
        !options.roi &&
        !before.length &&
        !rawB.length,
      paperCut =
        scan && options.sensitivity < 8 && !options.ignoreMarkup
          ? scanPaperCut(pa, pb, options.sensitivity)
          : undefined,
      maskA = inkMask(pa, w, h, options.ignoreMarkup, paperCut),
      maskB = inkMask(pb, w, h, options.ignoreMarkup, paperCut),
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
      if (!matrix || !inverse(matrix))
        throw new Error("Choose three non-collinear points on each drawing.");
    }
    if (scan) {
      matrix = scanAlignment(maskA, maskB, w, h, matrix) || matrix;
      if (
        !options.ignoreMarkup &&
        ra.canvas.width === rb.canvas.width &&
        (ra.canvas.height === rb.canvas.height ||
          (options.photo &&
            Math.abs(ra.canvas.height - rb.canvas.height) <= 0.02 * h)) &&
        matrix.score !== 0
      )
        matrix =
          fitOptics(
            gray(pa, w, h, false),
            gray(pb, w, h, false),
            w,
            h,
            matrix,
          ) || matrix;
      if (paperCut) matrix.paperCut = paperCut;
    }
    // PDF renderPage normalizes to a common width, even with Page alignment.
    // A zero-flag result alone cannot prove that the print scales agree.
    if (
      Math.max(
        Math.abs(Math.log(ra.pageWidth / rb.pageWidth)),
        Math.abs(Math.log(ra.pageHeight / rb.pageHeight)),
      ) > 0.002
    )
      matrix.mediaChange = true;
    if (
      matrix.kind === "AUTO" &&
      !matrix.scanScale &&
      !matrix.optical &&
      Math.max(
        Math.abs(Math.hypot(matrix.a, matrix.b) - 1),
        Math.abs(Math.hypot(matrix.c, matrix.d) - 1),
      ) > 0.002
    )
      matrix.boundsScale = true;
    const registered =
      (matrix.optical || matrix.angle || matrix.scanScale) &&
      (await renderAlignedScan(
        rb,
        w,
        h,
        matrix,
        !!(matrix.optical || matrix.scanAffine) &&
          state.quality === "standard" &&
          4 * w * h <= MAX_PIXELS,
      ));
    if (matrix.optical && !registered)
      throw Error(
        "Could not rectify this scan. Try Standard detail or Page alignment.",
      );
    const aligned = registered || warp(b, w, h, matrix),
      alignedPixels = pixels(aligned),
      maskAligned = inkMask(
        alignedPixels,
        w,
        h,
        options.ignoreMarkup,
        paperCut,
      ),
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
        state.quality === "standard",
      ),
      after = alignedText(rawB, inverse(matrix));
    if (
      (matrix.optical || matrix.angle || matrix.scanScale) &&
      !options.ignoreMarkup &&
      options.sensitivity < 8
    ) {
      const grayA = gray(pa, w, h, false),
        grayB = gray(alignedPixels, w, h, false);
      matrix.softEdges = reconcileScanEdges(
        comparison,
        grayA,
        grayB,
        w,
        h,
        options.sensitivity,
        paperCut,
      );
      if (
        (matrix.scanScale || matrix.optical) &&
        state.quality === "standard" &&
        options.sensitivity >= 6
      )
        matrix.densityPixels = recoverScanStrokes(
          comparison,
          grayA,
          grayB,
          w,
          h,
        );
    }
    const regions = flagDrift(changesFromMask(comparison.all, w, h), w, h);
    const changes = classifyRegions({
      boxes: await verifyScanRegions(
        regions,
        comparison,
        w,
        h,
        ra,
        rb,
        matrix,
        options,
      ),
      before,
      after,
      a: maskA,
      b: maskAligned,
      comparison,
      w,
      h,
      roi: options.roi,
    });
    await recheckFineMarks(changes, ra, rb, matrix, options);
    if (scan)
      markScanCoverage(
        changes,
        comparison,
        w,
        matrix,
        ra.canvas.width,
        ra.canvas.height,
        rb.canvas.width,
        rb.canvas.height,
      );
    const marked = markupCanvas(aligned, changes, options.dimmer),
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
      after,
    };
  }
  function opticalNote(o) {
    const labels = [];
    if (o.perspective >= 0.0018) labels.push("PERSPECTIVE");
    if (o.bow >= (1.35 * o.r) / 750)
      labels.push(o.axis ? "STRONG PAGE BOW" : "PAGE BOW");
    return labels.join(" + ");
  }
  function matrixNote(m) {
    const media = m.mediaChange
      ? " · PDF PAGE SIZE DIFFERS · CHECK DIMENSIONS"
      : "";
    if (m.kind === "PAGE") return "PAGE ALIGN" + media;
    if (m.kind === "MANUAL") return "MANUAL 3-POINT ALIGN" + media;
    if (m.optical)
      return (
        "AUTO ALIGN · " + opticalNote(m.optical) + " · CHECK DIMENSIONS" + media
      );
    const scale = (
      ((Math.hypot(m.a, m.b) + Math.hypot(m.c, m.d)) / 2) *
      100
    ).toFixed(2);
    return (
      "AUTO ALIGN · " +
      (m.scanAffine ? "AFFINE SCAN" : scale + "% SCALE") +
      (m.angle ? " · SCAN SKEW " + m.angle.toFixed(2) + "°" : "") +
      (m.scanAffine
        ? " · X " +
          (100 * m.scanAffine.sx).toFixed(2) +
          "% · Y " +
          (100 * m.scanAffine.sy).toFixed(2) +
          "% · SHEAR " +
          m.scanAffine.skew.toFixed(2) +
          "° · CHECK DIMENSIONS"
        : m.scanScale
          ? " · UNIFORM RESCALE · CHECK DIMENSIONS"
          : "") +
      media +
      (m.boundsScale ? " · EXTENT FIT · CHECK DIMENSIONS" : "") +
      (m.densityPixels ? " · " + m.densityPixels + " INK COVERAGE PX" : "") +
      (m.paperCut ? " · TINTED PAPER" : "") +
      (m.matchedStrokes
        ? " · " + m.matchedStrokes + " STROKES MATCHED AT 2×"
        : "") +
      (m.softEdges ? " · " + m.softEdges + " SOFT EDGE PX" : "")
    );
  }

  async function compare() {
    if (state.busy || !state.A || !state.B) return;
    if (state.alignment === "manual" && state.anchors.length !== 3) {
      openAnchors();
      return;
    }
    if (!$("acceptMap").hidden && !$("checkedMap").checked) {
      $("pairing").open = true;
      $("checkedMap").focus();
      $("mapNote").textContent =
        "Confirm the pairings below before comparing. Correct page matches first.";
      return;
    }
    const all = state.pairs.length,
      pages = parsePages($("pages").value, all);
    if (!pages.length) {
      alert("Enter row numbers in range 1 to " + all + " (e.g. 1 or 1-3).");
      return;
    }
    if (!allowClear()) return;
    state.busy = true;
    ready();
    clearResults();
    $("status").classList.add("show");
    const config = comparisonConfig(state, $);
    state.settings = [
      state.mode,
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
        const page = pages[index],
          row = state.pairs[page - 1],
          { pageA, pageB } = row;
        updateStatus(
          index,
          pages.length,
          "ALIGNING + COMPARING ROW " +
            page +
            " (" +
            (index + 1) +
            " / " +
            pages.length +
            ")",
        );
        await nextFrame();
        if (pageA && pageB) {
          const [ra, rb] = await Promise.all([
            renderPage(state.A.pdf, pageA, QUALITY[state.quality]),
            renderPage(state.B.pdf, pageB, QUALITY[state.quality]),
          ]);
          // A photograph has no comparable text layer. Avoid treating an
          // entire sheet of selectable labels as removed or newly added.
          const photo = state.A.photo || state.B.photo;
          const [textA, textB] = photo
              ? [[], []]
              : await Promise.all([
                  textItems(state.A.pdf, pageA, ra),
                  textItems(state.B.pdf, pageB, rb),
                ]),
            analysis = await analysePair(
              ra,
              rb,
              { ...options, photo },
              textA,
              textB,
            ),
            asTags = (runs) =>
              runs
                .map((t) => ({ ...t, text: normalText(t.text) }))
                .filter((t) => tagLike(t.text)),
            tagsA = asTags(textA),
            tagsB = asTags(analysis.after),
            tags = tagChanges(tagsA, tagsB, analysis.changes);
          for (const box of analysis.changes)
            box.tags = tagChanges(tagsA, tagsB, [box]);
          results.push({
            page,
            ...row,
            status: analysis.changes.length ? "changed" : "same",
            sourceScale: ra.scale,
            w: analysis.w,
            h: analysis.h,
            matrix: analysis.matrix,
            orientation: [
              ra.turn && "A +" + ra.turn + "°",
              rb.turn && "B +" + rb.turn + "°",
            ]
              .filter(Boolean)
              .join(" · "),
            changes: analysis.changes,
            tags,
            imgA: analysis.a.toDataURL("image/jpeg", 0.9),
            imgB: analysis.aligned.toDataURL("image/jpeg", 0.9),
            imgMarked: analysis.marked.toDataURL("image/jpeg", 0.9),
            imgOverlay: analysis.overlay.toDataURL("image/jpeg", 0.9),
          });
        } else if (pageB) {
          const r = await renderPage(
              state.B.pdf,
              pageB,
              QUALITY[state.quality],
            ),
            c = r.canvas,
            ctx = c.getContext("2d");
          ctx.strokeStyle = "#e86b20";
          ctx.lineWidth = Math.max(3, c.width / 600);
          ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
          results.push({
            page,
            ...row,
            status: "added",
            sourceScale: r.scale,
            w: c.width,
            h: c.height,
            matrix: ident(),
            changes: [
              {
                suggestion: "Sheet added",
                evidence: "Only in the revised set. Verify pairing.",
                x: 8,
                y: 8,
                w: c.width - 16,
                h: c.height - 16,
              },
            ],
            tags: null,
            imgA: null,
            imgB: c.toDataURL("image/jpeg", 0.9),
            imgMarked: c.toDataURL("image/jpeg", 0.9),
            imgOverlay: null,
          });
        } else {
          const r = await renderPage(
            state.A.pdf,
            pageA,
            QUALITY[state.quality],
          );
          results.push({
            page,
            ...row,
            status: "removed",
            sourceScale: r.scale,
            w: r.canvas.width,
            h: r.canvas.height,
            matrix: ident(),
            changes: [
              {
                suggestion: "Sheet removed",
                evidence: "Only in the previous set. Verify pairing.",
                x: 8,
                y: 8,
                w: r.canvas.width - 16,
                h: r.canvas.height - 16,
              },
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
          "COMPARED ROW " +
            page +
            " (" +
            (index + 1) +
            " / " +
            pages.length +
            ")",
        );
      }
      state.runConfig = config;
      state.results = results;
      refreshIssues();
      renderSummary();
      renderResults();
      $("exportCsv").disabled = false;
      $("exportPdf").disabled = false;
      const count = changeLocations().length;
      $("previous").disabled = !count;
      $("next").disabled = !count;
      $("pairing").open = false;
      ribbon.select("review");
      if (count) navigate(1);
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
    if (
      r.some(
        (item) =>
          item.matrix.angle || item.matrix.scanScale || item.matrix.paperCut,
      )
    )
      words += " · SCAN CORRECTION · VERIFY OVERLAY";
    if (r.some((item) => item.matrix.optical))
      words += " · SCAN RECTIFIED · VERIFY OVERLAY AND DIMENSIONS";
    if (r.some((item) => item.matrix.mediaChange))
      words += " · PDF PAGE SIZE DIFFERS · CHECK DIMENSIONS";
    if (r.some((item) => item.matrix.scanAffine))
      words += " · UNEQUAL STRETCH OR SHEAR";
    if (r.some((item) => item.matrix.scanScale || item.matrix.boundsScale))
      words += " · SCALE ADJUSTED · CHECK DIMENSIONS";
    if (state.A.photo || state.B.photo)
      words += " · IMAGE IMPORT · VERIFY CROP AND SCALE";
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
        ? '<div class="drawingFrame"><img class="drawing" role="button" tabindex="0" src="' +
          src +
          '" alt="' +
          alt +
          '"></div>'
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
      "</div></div><p>Repeated tags count separately. Verify the locations against both drawings.</p></section>"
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
          '"><div class="card-head"><span class="sheet">ROW ' +
          String(item.page).padStart(2, "0") +
          " · " +
          escape(sourceName(item)) +
          '</span><span class="chip ' +
          kind +
          '">' +
          label +
          '</span><span class="shift">' +
          matrixNote(item.matrix) +
          (item.orientation ? " · " + escape(item.orientation) : "") +
          "</span></div>" +
          body +
          register(item.tags) +
          "</article>",
      );
    }
    $("results").innerHTML =
      out.join("") ||
      '<div class="notice empty">No regions flagged in this range. Enable “Show sheets without flags” to inspect every page.</div>';
    ribbon.sheets();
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
      sourceName(item) +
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
    $("reviewType").value = box.reviewType || "";
    $("suggestion").textContent = box.suggestion;
    $("evidence").textContent = box.evidence;
    $("readFlag").hidden = !(item.pageA && item.pageB);
    $("classification").classList.toggle(
      "caution",
      box.drift || box.suggestion === "Uncertain",
    );
    $("decision").value = box.decision || "Unreviewed";
    $("note").value = box.note || "";
    $("issueRef").value = box.ref || "";
    showPricing($, box);
    ribbon.display(item);
  }
  $("decision").onchange = (e) => {
    const b = changeLocations()[state.currentChange].box;
    b.decision = e.target.value;
    showPricing($, b);
    refreshIssues();
    count();
    ribbon.update();
  };
  window.addEventListener("beforeunload", (e) => {
    if (
      ink.hasWork() ||
      changeLocations().some(
        ({ box }) =>
          box.ref ||
          box.note ||
          box.reviewType ||
          box.estimateLine ||
          (box.impact && box.impact !== "Pending") ||
          (box.decision && box.decision !== "Unreviewed"),
      )
    ) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  $("note").oninput = (e) => {
    changeLocations()[state.currentChange].box.note = e.target.value;
  };
  // Render only the relevant area of each page into the issue sheet.
  // Both views use the same box and scale, even when several marks share an ID.
  async function issueView(item, src, boxes, caption, color) {
    const figure = document.createElement("figure"),
      title = document.createElement("figcaption");
    title.textContent = caption;
    title.style.color = color;
    figure.append(title);
    if (!src) {
      const absent = document.createElement("div");
      absent.className = "absent";
      absent.textContent = "Absent from this revision";
      figure.append(absent);
      return figure;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 540;
    const ctx = canvas.getContext("2d"),
      image = new Image();
    image.src = src;
    await image.decode();
    const { x, y, width } = evidenceWindow(boxes, item.w);
    const scale = canvas.width / width;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      image,
      -x * scale,
      -y * scale,
      item.w * scale,
      item.h * scale,
    );
    ctx.lineWidth = 4;
    ctx.strokeStyle = color;
    for (const b of boxes)
      ctx.strokeRect(
        (b.x - x) * scale - 5,
        (b.y - y) * scale - 5,
        b.w * scale + 10,
        b.h * scale + 10,
      );
    const clip = new Image();
    clip.src = canvas.toDataURL("image/jpeg", 0.94);
    clip.alt = caption;
    await clip.decode();
    figure.append(clip);
    return figure;
  }
  $("issuePrint").onclick = async () => {
    const rows = changeLocations(),
      groups = issueGroups(state.results);
    if (!groups.length || state.busy) return;
    if (groups.length > 100) {
      alert(
        "Print up to 100 issues per report. Export Issue CSV for the complete list.",
      );
      return;
    }
    const paper = $("paper");
    const noise = rows.filter(({ box }) => box.decision === "Noise").length;
    const included = groups.reduce((n, g) => n + g.regions.length, 0);
    $("workspace").inert = true;
    $("demo").disabled = true;
    $("issuePrint").querySelector("span").textContent = "Preparing…";
    try {
      paper.className = "issueSheet";
      paper.innerHTML =
        '<div class="issueTitle"><b>REDLINE REVIEW &nbsp; / &nbsp; DRAWING COMPARISON</b><span>FOR REVIEW</span></div><h1>Issue register</h1>' +
        '<p class="sourceFiles">A &nbsp; ' +
        escape(state.A.file.name) +
        " &nbsp; → &nbsp; B &nbsp; " +
        escape(state.B.file.name) +
        "</p>" +
        '<div class="counts">' +
        groups.length +
        (groups.length === 1 ? " issue" : " issues") +
        " &nbsp; / &nbsp; " +
        included +
        " of " +
        rows.length +
        " flags included &nbsp; / &nbsp; " +
        noise +
        " noise &nbsp; / &nbsp; " +
        (rows.length - noise - included) +
        " unassigned</div>";
      for (const g of groups) {
        const boxes = g.regions.map((n) => g.item.changes[n - 1]);
        const tile = document.createElement("article");
        const risk = boxes.some((b) => b.drift) ? " · Verify alignment" : "";
        tile.innerHTML =
          '<div class="ident"><strong>' +
          escape(g.ref) +
          "</strong><span>" +
          escape([...g.decisions].join(" / ")) +
          risk +
          "</span></div>" +
          '<div class="meta">Row ' +
          g.item.page +
          " &nbsp; / &nbsp; " +
          escape(sourceName(g.item)) +
          " &nbsp; / &nbsp; Regions " +
          g.regions.join(", ") +
          "</div>" +
          '<p class="issueNotes">' +
          escape([...g.notes].join("\n") || "No reviewer note") +
          "</p>";
        const pair = document.createElement("div");
        pair.className = "evidence";
        pair.append(
          await issueView(
            g.item,
            g.item.imgA,
            boxes,
            "A   /   PREVIOUS",
            "#b4382e",
          ),
          await issueView(
            g.item,
            g.item.imgB,
            boxes,
            "B   /   REVISED",
            "#005c9e",
          ),
        );
        tile.append(pair);
        paper.append(tile);
      }
      const footer = document.createElement("div");
      footer.className = "basis";
      footer.textContent =
        "Review basis  /  " +
        state.settings +
        "   ·   Only assigned, non-noise flags appear here. Check original drawings before sign-off.";
      paper.append(footer);
      await nextFrame();
      window.print();
    } catch (err) {
      paper.replaceChildren();
      console.error(err);
      alert("Issue report failed. Try a smaller selection of rows.");
    } finally {
      $("workspace").inert = false;
      $("demo").disabled = false;
      $("issuePrint").querySelector("span").textContent = "Print issues";
    }
  };
  // Do not store document bytes in the checkpoint or write into browser storage.
  async function digest(bytes) {
    if (!globalThis.crypto?.subtle)
      throw Error(
        "To use checkpoints, open the offline HTML file or use HTTPS.",
      );
    const result = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(result), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  }
  async function comparisonKey() {
    const hashes = [];
    for (const data of [state.A, state.B]) {
      if (!data.fingerprint)
        data.fingerprint = await digest(await data.file.arrayBuffer());
      hashes.push(data.fingerprint);
    }
    const layout = state.results.map((r) => [
      r.pageA,
      r.pageB,
      r.idA,
      r.idB,
      r.w,
      r.h,
      r.matrix,
      r.changes.map((b) => [b.x, b.y, b.w, b.h]),
    ]);
    return digest(
      new TextEncoder().encode(
        JSON.stringify([hashes, state.settings, layout]),
      ),
    );
  }
  async function checkpoint(file) {
    if (!state.results || state.busy) return;
    const status = $("sessionStatus");
    $("workspace").inert = true;
    $("demo").disabled = true;
    status.textContent = "Verifying the comparison…";
    try {
      const key = await comparisonKey();
      const flags = changeLocations();
      if (!file) {
        const entries = flags.map(reviewRecord);
        const payload = JSON.stringify({
          format: "redline-review/1",
          key,
          settings: state.settings,
          pairs: state.results.map((r) => [r.pageA, r.pageB]),
          markups: ink.save(),
          entries,
        });
        const blob = new Blob([payload], { type: "application/json" });
        if (blob.size > 16 * 1024 * 1024)
          throw Error("Checkpoint exceeds 16 MB. Export the CSV instead.");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download =
          state.B.file.name.replace(/\.pdf$/i, "") + "-review.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        status.textContent =
          "Checkpoint prepared. Keep your PDF originals and this JSON file together.";
      } else {
        if (file.size > 16 * 1024 * 1024)
          throw Error("Checkpoint exceeds 16 MB.");
        let saved;
        try {
          saved = JSON.parse(await file.text());
        } catch {
          throw Error("Choose a valid Readline Review checkpoint.");
        }
        const entries = validatedEntries(saved, key, flags.length);
        const layers = ink.validate(saved.markups);
        if (!allowClear()) {
          status.textContent = "Restore cancelled.";
          return;
        }
        ink.restore(layers);
        flags.forEach(({ box }, i) => Object.assign(box, entries[i]));
        refreshIssues();
        if (flags.length) navigate(0);
        status.textContent = "Restored " + entries.length + " region records.";
      }
    } catch (err) {
      status.textContent = err.message || "Could not process this checkpoint.";
    } finally {
      $("workspace").inert = false;
      $("demo").disabled = false;
    }
  }
  $("saveSession").onclick = () => checkpoint();
  $("restoreSession").onclick = () => $("savedFile").click();
  $("savedFile").onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) checkpoint(file);
  };
  $("report").onclick = async () => {
    $("paper").className = "";
    const rows = changeLocations(),
      paper = $("paper");
    if (rows.length > 100) {
      alert(
        "Print up to 100 regions at once. Export CSV for the full set or compare fewer pages.",
      );
      return;
    }
    paper.innerHTML =
      "<h1>Readline Review &nbsp; / &nbsp; Change register</h1><p>" +
      escape(state.A.file.name) +
      " → " +
      escape(state.B.file.name) +
      "</p><p>" +
      escape(state.settings) +
      "<br>Sheets in scope · " +
      state.results
        .map((i) => escape(sourceName(i)) + " (" + i.changes.length + ")")
        .join(", ") +
      "</p><p>Counts indicate flagged regions. Check original drawings before approval.</p>" +
      rows
        .map(
          (row) =>
            "<article><h2>" +
            escape(label(row)) +
            (row.box.ref ? " · " + escape(row.box.ref) : "") +
            " &nbsp; / &nbsp; " +
            escape(row.box.decision || "Unreviewed") +
            "</h2><p>Suggested · " +
            escape(row.box.suggestion) +
            " · " +
            escape(row.box.evidence) +
            "<br>Reviewer · " +
            escape(row.box.reviewType || "Unclassified") +
            '</p><div class="pair">' +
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
        "Row",
        "Previous page",
        "Previous ID",
        "Revised page",
        "Revised ID",
        "Sheet status",
        "Region",
        "Issue",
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
        "Estimate status",
        "Estimate line or reason",
        "Pricing gap",
        "Suggested change",
        "Evidence",
        "Reviewer classification",
      ],
    ];
    for (const item of state.results) {
      const settings =
        state.settings +
        (item.matrix.optical ||
        item.matrix.angle ||
        item.matrix.scanScale ||
        item.matrix.paperCut ||
        item.matrix.mediaChange ||
        item.matrix.boundsScale
          ? " · " + matrixNote(item.matrix)
          : "");
      const prefix = [
        state.A.file.name,
        state.B.file.name,
        item.page,
        item.pageA,
        item.idA,
        item.pageB,
        item.idB,
        item.status,
      ];
      if (!item.changes.length)
        rows.push([
          ...prefix,
          ...Array(11).fill(""),
          settings,
          ...Array(3).fill(""),
          "",
          "",
          "",
        ]);
      item.changes.forEach((b, i) =>
        rows.push([
          ...prefix,
          i + 1,
          b.ref,
          b.decision || "Unreviewed",
          b.note,
          b.drift ? "Yes" : "",
          b.x,
          b.y,
          b.w,
          b.h,
          b.tags?.add.join(" | "),
          b.tags?.remove.join(" | "),
          settings,
          b.decision === "Confirmed" ? b.impact || "Pending" : "",
          b.decision === "Confirmed" ? b.estimateLine : "",
          b.decision === "Confirmed" ? (pricingGap(b) ? "Yes" : "No") : "",
          b.suggestion,
          b.evidence,
          b.reviewType || "",
        ]),
      );
    }
    saveRows(rows, "review");
  };

  $("previous").addEventListener("click", () => navigate(-1));
  $("next").addEventListener("click", () => navigate(1));
  $("showSame").addEventListener("change", renderResults);

  function previewData() {
    return Promise.all([
      renderPage(state.A.pdf, firstPair()?.pageA || 1, 1500),
      renderPage(state.B.pdf, firstPair().pageB, 1500),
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
    if (!firstPair()) {
      activateAlign("auto");
      alert("Match at least one sheet before setting anchors.");
      return;
    }
    if (!state.A || !state.B) return;
    state.modal = {
      type: "anchors",
      stage: state.anchors.length ? "a" : "a",
      pending: null,
      preview: null,
    };
    state.modal.trigger = document.activeElement;
    $("modal").classList.add("show");
    $("workspace").inert = true;
    $("modal").focus();
    const request = state.modal;
    $("modalContent").innerHTML =
      '<div class="modal-head"><div><h2>Manual alignment — three matching points</h2><p>Use stable drawing geometry: border intersections, terminal corners, or grid intersections. Do not use a revision cloud, text, or page edge.</p></div><span class="spacer"></span><button class="button" id="closeModal">Close</button></div><div class="modal-body"><div class="notice warn">Loading the first paired sheet…</div></div>';
    try {
      const preview = await previewData();
      if (state.modal !== request) return;
      request.preview = preview;
      renderAnchorModal();
    } catch (err) {
      if (state.modal !== request) return;
      $("modalContent").querySelector(".modal-body").innerHTML =
        '<button class="button" id="cancelPreview">Close preview</button><div class="notice warn">Could not render a preview: ' +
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
    if (!state.modal) return;
    const trigger = state.modal.trigger;
    state.modal = null;
    $("workspace").inert = false;
    trigger?.focus();
    $("modal").classList.remove("show");
    $("modalContent").innerHTML = "";
  }
  $("modal").addEventListener("click", (e) => {
    if (
      e.target === $("modal") ||
      ["closeModal", "cancelPreview"].includes(e.target.id)
    )
      closeModal();
  });
  $("anchors").addEventListener("click", openAnchors);

  // Local, explicitly selected numeric crops. Re-render the original PDF
  // so that overlay colors and the fitted warp cannot change a digit.
  async function openDigits(location) {
    const row = location?.item || firstPair();
    if (!row?.pageA || !row?.pageB) return;
    const m = (state.modal = {
      type: "digits",
      trigger: document.activeElement,
      side: "A",
      reads: {},
      clips: {},
      seq: 0,
    });
    $("workspace").inert = true;
    $("modal").classList.add("show");
    $("modal").focus();
    $("modalContent").innerHTML =
      `<div class="modal-head"><div><h2>Read a dimension</h2>
      <p>Original PDF pixels · Offline · Verify both crops before using a reading.</p></div><span class="spacer"></span>
      <button class="button" id="closeModal">Close</button></div>
      <div class="modal-body">
      <div class="read-tools"><button class="button" id="digitA">A · Previous</button>
      <button class="button" id="digitB">B · Revised</button>
      <button class="button" id="digitFull">Whole sheet</button>
      <span id="digitStep" role="status"></span></div>
      <div class="align-pane" id="digitPane"><canvas id="digitView"></canvas><i class="roi-draft" hidden></i></div>
      <div id="digitReads" aria-live="polite"></div>
      <p>Use a horizontal number with a little white space on all sides. Include inch marks or omit units. Include the complete fraction and its separator. Exclude arrows, signs, adjacent dimensions and tolerances.</p>
      </div>`;
    $("closeModal").onclick = closeModal;
    const view = $("digitView"),
      pane = $("digitPane"),
      rect = pane.querySelector("i"),
      hint = $("digitStep");
    const ctx = view.getContext("2d", { willReadFrequently: true });
    let ready = false,
      zoom = false,
      drag = null;
    function results() {
      const { A, B } = m.reads;
      $("digitReads").innerHTML =
        ["A", "B"]
          .map((side) => {
            const reading = m.reads[side];
            const preview = m.clips[side]
              ? '<img alt="Selected ' +
                side +
                ' crop" src="' +
                m.clips[side] +
                '">'
              : "";
            return (
              "<div>" +
              preview +
              "<b>" +
              side +
              "</b> " +
              (reading === undefined
                ? "Choose a number"
                : reading
                  ? escape(reading.text) +
                    (reading.inches ? "″" : " · verify unit")
                  : "Unclear · reselect") +
              "</div>"
            );
          })
          .join("") +
        (A && B
          ? "<div>" +
            (dimensionReader.equal(A.text, B.text)
              ? "Same number"
              : "Different numbers") +
            " · verify units and scale</div>"
          : "");
    }
    function center(side) {
      if (!location) return;
      const { box, item } = location;
      let pt = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
      if (side === "B")
        pt = item.matrix.optical
          ? opticalPoint(item.matrix.optical, pt.x, pt.y)
          : point(item.matrix, pt.x, pt.y);
      return { x: pt.x / item.w, y: pt.y / item.h };
    }
    async function show(side, focus) {
      if (state.modal !== m) return;
      m.side = side;
      const seq = ++m.seq;
      const doc = state[side].pdf,
        pageNo = row["page" + side];
      ready = false;
      drag = null;
      rect.hidden = true;
      hint.textContent = "Rendering page " + pageNo + "…";
      for (const s of ["A", "B"])
        $("digit" + s).classList.toggle("primary", s === side);
      try {
        const page = await doc.getPage(pageNo),
          base = drawingViewport(page, 1);
        const scale = (focus ? 6000 : 1500) / Math.max(base.width, base.height);
        const vp = drawingViewport(page, scale);
        const temp = document.createElement("canvas");
        temp.width = focus ? 1100 : Math.ceil(vp.width);
        temp.height = focus ? 390 : Math.ceil(vp.height);
        const tx = focus ? Math.round(temp.width / 2 - vp.width * focus.x) : 0;
        const ty = focus
          ? Math.round(temp.height / 2 - vp.height * focus.y)
          : 0;
        await page.render({
          canvasContext: temp.getContext("2d"),
          viewport: vp,
          transform: [1, 0, 0, 1, tx, ty],
          background: "white",
        }).promise;
        if (state.modal !== m || seq !== m.seq) return;
        view.width = temp.width;
        view.height = temp.height;
        ctx.drawImage(temp, 0, 0);
        zoom = !!focus;
        ready = true;
        pane.classList.toggle("overview", !zoom);
        hint.textContent =
          "Page " +
          pageNo +
          " · " +
          (zoom
            ? "Drag a box around one number."
            : "Click a dimension to zoom in.");
      } catch {
        if (state.modal === m && seq === m.seq)
          hint.textContent = "Page unavailable. Try the other sheet.";
      }
    }
    for (const s of ["A", "B"])
      $("digit" + s).onclick = () => show(s, center(s));
    $("digitFull").onclick = () => show(m.side);
    function region(e) {
      const pt = normalisedPoint(view, e);
      const x = Math.min(pt.x, drag.x),
        y = Math.min(pt.y, drag.y),
        w = Math.abs(pt.x - drag.x),
        h = Math.abs(pt.y - drag.y);
      rect.hidden = false;
      rect.style.cssText =
        "left:" +
        100 * x +
        "%;top:" +
        100 * y +
        "%;width:" +
        100 * w +
        "%;height:" +
        100 * h +
        "%";
      return [
        Math.floor(x * view.width),
        Math.floor(y * view.height),
        Math.ceil(w * view.width),
        Math.ceil(h * view.height),
      ];
    }
    view.onpointerdown = (e) => {
      if (!ready || !e.isPrimary) return;
      const pt = normalisedPoint(view, e);
      if (!zoom) {
        show(m.side, pt);
        return;
      }
      view.setPointerCapture(e.pointerId);
      drag = pt;
      rect.hidden = true;
    };
    view.onpointermove = (e) => {
      if (ready && drag && e.isPrimary) region(e);
    };
    view.onpointercancel = () => {
      drag = null;
      rect.hidden = true;
    };
    view.onpointerup = (e) => {
      if (!ready || !drag || !e.isPrimary) return;
      const box = region(e);
      drag = null;
      m.reads[m.side] = null;
      delete m.clips[m.side];
      if (box[2] >= 4 && box[3] >= 10) {
        const patch = ctx.getImageData(...box);
        const clip = document.createElement("canvas");
        clip.width = patch.width;
        clip.height = patch.height;
        clip.getContext("2d").putImageData(patch, 0, 0);
        m.clips[m.side] = clip.toDataURL("image/png");
        m.reads[m.side] = dimensionReader.read(patch);
      }
      results();
    };
    results();
    await show("A", center("A"));
  }
  $("readDimension").onclick = () => openDigits();
  $("readFlag").onclick = () =>
    openDigits(changeLocations()[state.currentChange]);

  async function openWindow() {
    if (!state.A) return;
    state.modal = {
      type: "window",
      preview: null,
      draft: state.roi ? { ...state.roi } : null,
      start: null,
    };
    state.modal.trigger = document.activeElement;
    $("modal").classList.add("show");
    $("workspace").inert = true;
    $("modal").focus();
    const request = state.modal;
    $("modalContent").innerHTML =
      '<div class="modal-head"><div><h2>Select compare window</h2><p>Drag over the drawing area you want to compare. Areas outside this window, such as a title block, are ignored.</p></div></div><div class="modal-body"><div class="notice warn">Loading the first paired sheet…</div></div>';
    try {
      const preview = (
        await renderPage(state.A.pdf, firstPair()?.pageA || 1, 1500)
      ).canvas.toDataURL("image/jpeg", 0.92);
      if (state.modal !== request) return;
      request.preview = preview;
      renderWindowModal();
    } catch (err) {
      if (state.modal !== request) return;
      $("modalContent").querySelector(".modal-body").innerHTML =
        '<button class="button" id="cancelPreview">Close preview</button><div class="notice warn">Could not render a preview: ' +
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
    for (const b of $("alignment").querySelectorAll("button")) {
      b.classList.toggle("active", b.dataset.align === v);
      b.setAttribute("aria-pressed", String(b.dataset.align === v));
    }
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

  let zoomTrigger;
  $("results").addEventListener("keydown", (e) => {
    if (e.target.matches(".drawing") && ["Enter", " "].includes(e.key)) {
      e.preventDefault();
      e.target.click();
    }
  });
  $("results").addEventListener("click", (e) => {
    if (!e.target.classList.contains("drawing")) return;
    zoomTrigger = document.activeElement;
    $("lightImage").src = e.target.src;
    $("lightImage").classList.remove("full");
    $("lightbox").classList.add("show");
    $("workspace").inert = true;
    $("lightbox").focus();
  });
  $("lightImage").addEventListener("click", (e) => {
    e.stopPropagation();
    e.currentTarget.classList.toggle("full");
  });
  $("lightbox").addEventListener("click", () => {
    $("lightbox").classList.remove("show");
    $("lightImage").src = "";
    $("workspace").inert = false;
    zoomTrigger?.focus();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal();
      if ($("lightbox").classList.contains("show")) $("lightbox").click();
    }
  });

  $("exportPdf").addEventListener("click", async () => {
    if (!state.results || !window.jspdf) return;
    const { jsPDF } = window.jspdf;
    let doc = null;
    for (const item of state.results) {
      const band = Math.max(32, Math.round(item.w * 0.029)),
        orientation = item.w > item.h + band ? "l" : "p";
      if (!doc)
        doc = new jsPDF({
          orientation,
          unit: "px",
          format: [item.w, item.h + band],
          hotfixes: ["px_scaling"],
        });
      else doc.addPage([item.w, item.h + band], orientation);
      const background =
        state.view === "overlay" && item.imgOverlay
          ? item.imgOverlay
          : item.imgMarked || item.imgA;
      const image = await ink.flatten(item, background);
      if (image) doc.addImage(image, "JPEG", 0, 0, item.w, item.h);
      doc.setFillColor(20, 42, 56);
      doc.rect(0, item.h, item.w, band, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(band * 0.33);
      doc.text(
        "ROW " +
          item.page +
          "   /   " +
          sourceName(item) +
          "   /   " +
          (item.status === "same" ? "NO FLAGS" : item.status.toUpperCase()) +
          "   /   " +
          item.changes.length +
          " REGIONS",
        band * 0.45,
        item.h + band * 0.65,
      );
      if (item.status === "removed") {
        doc.setFontSize(24);
        doc.setTextColor(201, 37, 45);
        doc.text(
          "Page A" + item.pageA + " was removed",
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
  installProjects({
    ink,
    ribbon,
    $,
    state,
    changeLocations,
    comparisonKey,
    refreshIssues,
    navigate,
    loadFiles,
    compare,
    drawMap,
    activateAlign,
  });
  installRegister({
    pdfjsLib,
    renderPage,
    normalisedPoint,
    loaded: () => ({ A: state.A, B: state.B }),
    applyIds(ids) {
      if (state.busy || !allowClear()) return false;
      for (const [side, values] of Object.entries(ids))
        state[side].ids = values;
      clearResults();
      $("results").innerHTML =
        '<div class="notice empty">Drawing IDs updated. Check the new pairs before comparing.</div>';
      plan();
      ready();
      ribbon.select("compare");
      return true;
    },
  });

  $("workspace").inert = false;
  $("startup").hidden = true;
  ready();
})().catch((err) => {
  console.error(err);
  document.getElementById("startup").textContent =
    "PDF tools unavailable. Open the offline build in a current browser.";
});
