// A confirmed flag stays open for pricing until the reviewer supplies a reference or reason.
function pricingGap(box) {
  return (
    box.decision === "Confirmed" &&
    (!["Priced", "No cost impact"].includes(box.impact) ||
      !box.estimateLine?.trim())
  );
}
function reviewRecord({ box }) {
  return {
    ref: box.ref || "",
    note: box.note || "",
    decision: box.decision || "Unreviewed",
    reviewType: box.reviewType || "",
    impact: box.impact || "Pending",
    estimateLine: box.estimateLine || "",
  };
}
function showPricing($, box) {
  const active = box.decision === "Confirmed";
  $("impact").disabled = $("estimateLine").disabled = !active;
  $("impact").value = box.impact || "Pending";
  if ($("estimateLine").value !== (box.estimateLine || ""))
    $("estimateLine").value = box.estimateLine || "";
  $("estimateLine").placeholder =
    box.impact === "No cost impact"
      ? "Explain why the price is unchanged"
      : "Estimate line, e.g. Lighting / 24";
  $("pricingStatus").textContent = !active
    ? "Confirm the change before pricing."
    : !pricingGap(box)
      ? "Reference recorded · verify in estimate"
      : box.impact === "Priced"
        ? "Estimate line missing"
        : box.impact === "No cost impact"
          ? "Reason missing"
          : "Pricing open";
}

// Only predefined numeric fields may cross the review-counts export boundary.
function reviewCounts(rows, config) {
  const counts = {
    mappedRows: config.total,
    comparedRows: rows.length,
    skippedRows: config.total - rows.length,
    partialWindow: Number(Boolean(config.roi)),
    colorFilter: Number(config.ignoreMarkup),
    addedSheets: 0,
    removedSheets: 0,
    rowsWithOpenFlags: 0,
    totalFlags: 0,
    unreviewed: 0,
    needsCheck: 0,
    confirmed: 0,
    noise: 0,
    missingIssueId: 0,
    confirmedPricingGaps: 0,
  };
  for (const row of rows) {
    if (row.status === "added") counts.addedSheets++;
    if (row.status === "removed") counts.removedSheets++;
    let open = false;
    for (const b of row.changes) {
      counts.totalFlags++;
      if (pricingGap(b)) counts.confirmedPricingGaps++;
      if (b.decision === "Confirmed") counts.confirmed++;
      else if (b.decision === "Noise") counts.noise++;
      else {
        open = true;
        if (b.decision === "Needs check") counts.needsCheck++;
        else counts.unreviewed++;
      }
      if (b.decision !== "Noise" && !b.ref?.trim()) counts.missingIssueId++;
    }
    if (open) counts.rowsWithOpenFlags++;
  }
  return counts;
}

function comparisonConfig(state, $) {
  return structuredClone({
    total: state.pairs.length,
    mode: state.mode,
    map: state.map,
    idA: state.A.ids,
    idB: state.B.ids,
    alignment: state.alignment,
    anchors: state.anchors,
    quality: state.quality,
    roi: state.roi,
    rows: $("pages").value,
    sensitivity: $("sensitivity").value,
    dimmer: $("dimmer").checked,
    ignoreMarkup: $("ignoreMarkup").checked,
  });
}

function installProjects({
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
}) {
  $("showCounts").onclick = () => {
    if (!state.results || state.busy) return;
    const counts = reviewCounts(state.results, state.runConfig);
    $("countsPreview").textContent = JSON.stringify(counts, null, 2);
    $("countsTitle").textContent =
      counts.unreviewed +
      counts.needsCheck +
      " to review · " +
      counts.confirmedPricingGaps +
      " pricing gaps · " +
      counts.skippedRows +
      " rows skipped";
    $("downloadCounts").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(counts, null, 2)], {
          type: "application/json",
        }),
      );
      a.download = "review-counts.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    };
    $("countsDialog").showModal();
  };
  $("closeCounts").onclick = () => $("countsDialog").close();
  for (const name of ["impact", "estimateLine"]) {
    $(name).addEventListener(name === "impact" ? "change" : "input", (e) => {
      const box = changeLocations()[state.currentChange].box;
      if (box.decision !== "Confirmed") return;
      if (
        name === "impact" &&
        box.estimateLine &&
        !confirm(
          "Changing the estimate status clears the previous reference or reason. Continue?",
        )
      ) {
        showPricing($, box);
        return;
      }
      box[name] = e.target.value;
      if (name === "impact") box.estimateLine = "";
      showPricing($, box);
      ribbon.update();
    });
  }
  $("nextOpen").onclick = () =>
    jump((box) => !["Confirmed", "Noise"].includes(box.decision));
  $("nextPrice").onclick = () => jump(pricingGap);
  function jump(predicate) {
    const flags = changeLocations();
    for (let step = 1; step <= flags.length; step++) {
      const i = (state.currentChange + step) % flags.length;
      if (predicate(flags[i].box)) {
        state.currentChange = i;
        navigate(0);
        return;
      }
    }
    $("showCounts").click();
  }

  const bridge = window.webkit?.messageHandlers?.redline;
  if (!bridge) return;
  $("projects").hidden = false;
  $("mode").textContent = "LOCAL LIBRARY · MANUAL SAVE";
  $("saveSession").querySelector("span").textContent = "Export notes";
  const status = $("projectStatus"),
    select = $("snapshots"),
    title = $("projectName");
  const request = async (op, args = {}) => {
    const response = JSON.parse(
      await bridge.postMessage(JSON.stringify({ op, ...args })),
    );
    if (response.error) throw Error(response.error);
    return response.value;
  };
  async function list(selected) {
    const entries = await request("list");
    select.replaceChildren();
    for (const item of entries) select.add(new Option(item.title, item.key));
    if (selected) select.value = selected;
    $("openSnapshot").disabled = $("deleteSnapshot").disabled = !entries.length;
    if (!entries.length) select.add(new Option("No snapshots yet", ""));
  }

  async function action(fn) {
    if (state.busy || $("vaultBusy").open) return;
    $("vaultBusy").showModal();
    status.textContent = "";
    try {
      status.textContent = await fn();
    } catch (err) {
      status.textContent = err.message || "Library operation failed.";
    } finally {
      $("vaultBusy").close();
      ribbon.select("project");
      $("projectStatus").scrollIntoView({ block: "nearest" });
    }
  }
  $("vaultBusy").oncancel = (e) => e.preventDefault();

  function pack(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () =>
        reject(Error("Cannot read original PDF. Check the source file."));
      reader.onload = () =>
        resolve({ name: file.name, bytes: reader.result.split(",")[1] });
      reader.readAsDataURL(file);
    });
  }
  function unpack(raw) {
    const b = atob(raw.bytes),
      bytes = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
    return new File([bytes], raw.name, { type: "application/pdf" });
  }
  $("saveSnapshot").onclick = () =>
    action(async () => {
      if (!state.results || !state.runConfig)
        throw Error("Compare the drawings before saving.");
      if (!title.value.trim()) throw Error("Enter a project name first.");
      if (state.A.file.size + state.B.file.size > 45 * 1024 * 1024)
        throw Error("The two PDFs exceed 45 MiB. Compare a smaller batch.");
      const entries = changeLocations().map(reviewRecord);
      const project = {
        version: 1,
        A: await pack(state.A.file),
        B: await pack(state.B.file),
        config: state.runConfig,
        cursor: state.currentChange,
        review: {
          format: "redline-review/1",
          key: await comparisonKey(),
          markups: ink.save(),
          entries,
        },
      };
      const name =
        title.value.trim() +
        " · " +
        new Date().toISOString().slice(0, 19).replace("T", " ") +
        " UTC";
      const key = await request("save", { title: name, project });
      await list(key);
      return "Saved an encrypted snapshot of the last comparison and its notes.";
    });

  $("openSnapshot").onclick = () =>
    action(async () => {
      const selected = select.selectedOptions[0];
      const project = await request("load", { key: select.value });
      const c = project.config;
      if (
        project.version !== 1 ||
        !["Sheet ID", "Page order", "Manual pairs"].includes(c.mode) ||
        !["standard", "high", "ultra"].includes(c.quality) ||
        !["page", "auto", "manual"].includes(c.alignment) ||
        ![c.idA, c.idB].every(
          (ids) =>
            Array.isArray(ids) && ids.every((id) => typeof id === "string"),
        ) ||
        mappedSheets(c.idA, c.idB, c.map).length !== c.total
      )
        throw Error("Unsupported library snapshot.");
      if (!(await loadFiles({ A: unpack(project.A), B: unpack(project.B) })))
        return "Open cancelled or PDFs unavailable.";
      if (state.A.pages !== c.idA.length || state.B.pages !== c.idB.length)
        throw Error("Sheet count mismatch.");
      state.A.ids = c.idA;
      state.B.ids = c.idB;
      state.auto = suggestPairs(c.idA, c.idB);
      state.map = c.map;
      state.mode = c.mode;
      drawMap();
      $("checkedMap").checked = true;
      state.anchors = c.anchors;
      state.roi = c.roi;
      activateAlign(c.alignment);
      state.quality = c.quality;
      $("quality")
        .querySelector('[data-quality="' + c.quality + '"]')
        .click();
      $("pages").value = c.rows;
      $("sensitivity").value = c.sensitivity;
      $("sensitivityValue").textContent = c.sensitivity;
      $("dimmer").checked = c.dimmer;
      $("ignoreMarkup").checked = c.ignoreMarkup;
      await compare();
      if (!state.results)
        throw Error(
          "Could not reproduce this comparison. The saved snapshot is unchanged.",
        );
      const flags = changeLocations();
      const entries = validatedEntries(
        project.review,
        await comparisonKey(),
        flags.length,
      );
      ink.restore(ink.validate(project.review.markups));
      flags.forEach(({ box }, i) => Object.assign(box, entries[i]));
      refreshIssues();
      if (flags.length) {
        state.currentChange =
          Number.isInteger(project.cursor) && flags[project.cursor]
            ? project.cursor
            : 0;
        navigate(0);
      }
      title.value = selected.text.split(" · ").slice(0, -1).join(" · ");
      return (
        "Opened and verified " +
        entries.length +
        " region records. Continue in Review."
      );
    });
  $("deleteSnapshot").onclick = () =>
    action(async () => {
      if (!(await request("delete", { key: select.value })))
        return "Deletion cancelled.";
      await list();
      return "Deleted one snapshot. Current work is still in memory.";
    });
  list().catch(
    () =>
      (status.textContent = "Could not read the library. Lock and try again."),
  );
}
if (typeof module !== "undefined")
  module.exports = { reviewCounts, pricingGap };
