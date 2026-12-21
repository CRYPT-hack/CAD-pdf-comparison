// Views onto the comparison in app.js. The ribbon holds no copy of the review.
function installRibbon({ $, state, navigate, changeLocations }) {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const collapse = $("collapseRibbon");
  function expand(on) {
    $("ribbon").hidden = !on;
    collapse.setAttribute("aria-expanded", String(on));
    collapse.title = (on ? "Collapse" : "Expand") + " ribbon";
    collapse.setAttribute("aria-label", collapse.title);
    $("setup").classList.toggle("collapsed", !on);
  }
  function select(name, focus = true) {
    const tab = $("tab-" + name);
    for (const t of tabs) {
      t.tabIndex = t === tab ? 0 : -1;
      t.setAttribute("aria-selected", String(t === tab));
      $(t.getAttribute("aria-controls")).hidden = t !== tab;
    }
    $("setup").dataset.active = name;
    expand(true);
    $("setup").dispatchEvent(new Event("tooltab"));
    if (focus) tab.focus({ preventScroll: true });
    tab.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  select("project", false);
  collapse.onclick = () => expand($("ribbon").hidden);
  tabs.forEach((tab, i) => {
    tab.onclick = () => select(tab.id.slice(4));
    tab.onkeydown = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      const next = {
        ArrowRight: i + 1,
        ArrowLeft: i - 1,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      tabs[(next + tabs.length) % tabs.length].click();
    };
  });

  function enable() {
    if (state.busy) return;
    const active = !!state.results;
    const flags = active && state.currentChange >= 0;
    for (const id of [
      "report",
      "showCounts",
      "saveSession",
      "restoreSession",
      "nextPrice",
      "nextOpen",
      "showSame",
    ])
      $(id).disabled = !active;
    $("full").disabled = !active || !$("sheet-" + page);
    for (const id of ["byId", "byOrder"])
      $(id).disabled = !(state.A && state.B);
    for (const id of ["previous", "next"]) $(id).disabled = !flags;
    if (!flags) {
      $("impact").disabled = $("estimateLine").disabled = true;
      $("pricingStatus").textContent = active
        ? "No regions flagged."
        : "Compare drawings to review pricing.";
      $("estimateLine").value = "";
      $("impact").value = "Pending";
    }
    if (!active) {
      $("issues").disabled = $("issuePrint").disabled = true;
      $("issues").querySelector("span").textContent = "Issue CSV (0)";
    }
    $("documentTitle").textContent =
      [state.A, state.B]
        .filter(Boolean)
        .map((x) => x.file.name.replace(/\.pdf$/i, ""))
        .join("   →   ") || "Workshop   /   A-101    ·    Sample project";
    for (const k of ["A", "B"])
      $("drop" + k).title = $("info" + k).textContent || "Choose a PDF";
  }

  // Sheet selection may point at an unchanged page without moving the review cursor.
  let page = null;
  const compact = matchMedia("(max-width: 1100px)");
  function showNavigation(show) {
    $("navigator").hidden = !show;
    $("toggleSheets").setAttribute("aria-expanded", String(show));
  }
  compact.addEventListener("change", () =>
    showNavigation(!!state.results && !compact.matches),
  );
  $("toggleSheets").onclick = () => showNavigation($("navigator").hidden);
  const boq = installBoq({ $, state, changeLocations, update });
  function reset() {
    boq.clear();
    page = null;
    showNavigation(false);
    $("sheetList").replaceChildren();
    $("flagList").replaceChildren();
    $("flagGroup").hidden = true;
  }
  function update() {
    boq.sync();
    $("stage").dispatchEvent(new Event("reviewsync"));
    if (!state.results) return;
    const counts = reviewCounts(state.results, state.runConfig);
    const gaps = counts.confirmedPricingGaps;
    $("gaps").textContent = gaps + " pricing gap" + (gaps === 1 ? "" : "s");
    $("gaps").classList.toggle("attention", gaps > 0);
    $("toReview").textContent =
      counts.unreviewed + counts.needsCheck + " to review";
    $("skipped").textContent = counts.skippedRows + " skipped";
    $("flagIndex").textContent =
      state.currentChange + 1 + " / " + counts.totalFlags;
    const box = changeLocations()[state.currentChange]?.box;
    if (!box) return;
    const needsPrice = pricingGap(box);
    $("pricingLink").classList.toggle("attention", needsPrice);
    $("costState").textContent =
      box.decision !== "Confirmed"
        ? "Open estimate"
        : needsPrice
          ? "Pricing gap · " + $("pricingStatus").textContent
          : box.impact + " · Check estimate";
    const current = $("flagList").querySelector('[aria-current="true"]');
    if (current) current.lastChild.textContent = flagLabel(box);
  }
  function flagLabel(box) {
    return (
      (box.reviewType || box.suggestion) +
      " · " +
      (box.decision || "Unreviewed")
    );
  }
  function choose(index) {
    state.currentChange = index;
    navigate(0);
    if (compact.matches) showNavigation(false);
  }
  function entry(primary, secondary) {
    const button = document.createElement("button");
    const title = document.createElement("strong"),
      detail = document.createElement("span");
    title.textContent = primary;
    detail.textContent = secondary;
    button.append(title, detail);
    return button;
  }
  function display(item, scroll = true) {
    const switched = page !== item.page;
    page = item.page;
    $("rowPosition").textContent =
      "Row " + page + " of " + state.runConfig.total;
    for (const card of $("results").querySelectorAll("article"))
      card.hidden = card.id !== "sheet-" + page;
    for (const row of $("sheetList").children)
      row.setAttribute("aria-current", String(+row.dataset.page === page));
    const card = $("sheet-" + page);
    if (switched) $("results").scrollTop = 0;
    $("flagGroup").hidden = $("review").hidden = !item.changes.length;
    $("flagCount").textContent = item.changes.length;
    if (!item.changes.length) {
      $("impact").disabled = $("estimateLine").disabled = true;
      $("estimateLine").value = "";
      $("impact").value = "Pending";
      $("pricingStatus").textContent = "No regions on this sheet.";
    }
    // Only add the numbered pins once per displayed sheet. Switching tabs never
    // invokes this code, and changing flags does not rebuild the page images.
    const start = changeLocations().findIndex((x) => x.item === item);
    if (switched || $("flagList").childElementCount !== item.changes.length) {
      $("flagList").replaceChildren();
      item.changes.forEach((box, i) => {
        const b = entry(String(i + 1).padStart(2, "0"), flagLabel(box));
        b.onclick = () => choose(start + i);
        $("flagList").append(b);
      });
    }
    for (const frame of card?.querySelectorAll(".drawingFrame") || []) {
      if (!frame.querySelector(".pin"))
        item.changes.forEach((box, i) => {
          const pin = document.createElement("button");
          pin.className = "pin";
          pin.textContent = i + 1;
          pin.setAttribute("aria-label", "Select region " + (i + 1));
          pin.style.left = (100 * box.x) / item.w + "%";
          pin.style.top = (100 * box.y) / item.h + "%";
          pin.onclick = () => choose(start + i);
          frame.append(pin);
        });
      frame
        .querySelectorAll(".pin")
        .forEach((pin, i) =>
          pin.setAttribute(
            "aria-current",
            String(start + i === state.currentChange),
          ),
        );
    }
    [...$("flagList").children].forEach((b, i) => {
      b.setAttribute("aria-current", String(start + i === state.currentChange));
      b.lastChild.textContent = flagLabel(item.changes[i]);
    });
    if (!$("navigator").hidden) {
      for (const list of [$("sheetList"), $("flagList")])
        list
          .querySelector('[aria-current="true"]')
          ?.scrollIntoView({ block: "nearest" });
    }
    update();
  }
  function sheets() {
    if (!state.results) return;
    const newRun = page === null;
    const rows = state.results.filter((row) => $("sheet-" + row.page));
    $("sheetCount").textContent = rows.length + " / " + state.results.length;
    $("full").disabled = !rows.length;
    $("sheetList").replaceChildren();
    for (const row of rows) {
      const b = entry(
        row.idB || row.idA || "Row " + row.page,
        "Row " +
          row.page +
          " · " +
          (row.status === "same"
            ? "No flags"
            : row.status === "changed"
              ? row.changes.length +
                " flag" +
                (row.changes.length === 1 ? "" : "s")
              : row.status),
      );
      const thumb = document.createElement("img");
      thumb.src = row.imgMarked || row.imgA || row.imgB;
      thumb.alt = "";
      thumb.loading = "lazy";
      b.prepend(thumb);
      b.dataset.page = row.page;
      b.onclick = () => {
        if (row.changes.length)
          choose(changeLocations().findIndex((x) => x.item === row));
        else {
          display(row);
          if (compact.matches) showNavigation(false);
        }
      };
      $("sheetList").append(b);
    }
    if (newRun) showNavigation(!compact.matches);
    const selected = rows.find((row) => row.page === page);
    if (selected) display(selected, false);
    else if (!newRun && state.currentChange >= 0) navigate(0);
    else if (rows.length) display(rows[0]);
    else {
      $("rowPosition").textContent = "No flagged rows";
      $("flagGroup").hidden = true;
      update();
    }
  }
  $("pricingLink").onclick = () => {
    select("estimate");
    ($("impact").disabled ? $("decision") : $("impact")).focus();
  };
  $("full").onclick = () => {
    // The revised sheet is second in split view.
    const images = $("sheet-" + page)?.querySelectorAll(".drawing");
    if (images?.length) images[images.length - 1].click();
  };
  return {
    enable,
    select,
    display,
    update,
    reset,
    sheets,
    choose,
    showNavigation,
  };
}
