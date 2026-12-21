// The display layer only reads the comparison. Magnification never changes
// the render scale used for measurement, registration, or exports.
function installDesk({
  $,
  state,
  ribbon,
  changeLocations,
  renderPage,
  pdfjsLib,
}) {
  const icons = {
    quickOpen: "M2 18V5h7l2 3h10v3M2 19l3-8h18l-3 8Z",
    quickSave: "M4 3h13l4 4v14H4zM8 3v7h8V3M8 21v-7h9v7",
    quickCompare:
      "M10 4H3v16h7M14 4h7v16h-7M12 2v20M6 9h3M15 9h3M6 13h3M15 13h3",
    railButton: "M3 4h18v16H3zM10 4v16M6 8h1M6 12h1M6 16h1",
    selectMode: "M5 3l14 10-7 1-4 7Z",
    panMode:
      "M6 13V7a1.5 1.5 0 0 1 3 0v4-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v8q0 4-3 6H9L3 14q-1-3 2-2l3 3",
    fitPage: "M7 3H3v4m14-4h4v4M3 17v4h4m14-4v4h-4M7 7h10v10H7Z",
    fitWide: "M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3",
    sheetPrev: "M15 5l-7 7 7 7",
    sheetNext: "M9 5l7 7-7 7",
    plus: "M5 12h14M12 5v14",
    minus: "M5 12h14",
    queueTool: "M3 4h18v16H3zM3 9h18M3 14h18M9 4v16",
    inspectTool: "M3 4h18v16H3zM13 4v16M16 8h2m-2 4h2m-2 4h2",
  };
  Object.assign(icons, {
    showRail: icons.railButton,
    whole: icons.fitPage,
    wide: icons.fitWide,
    hand: icons.panMode,
  });
  for (const [id, path] of Object.entries(icons)) {
    $(id).insertAdjacentHTML(
      "afterbegin",
      '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' +
        path +
        '"/></svg>',
    );
  }
  const labels = {
    project: ["Drawings", "Project tools", "Review notes", "Workspace"],
    compare: ["Registration", "Detection"],
    review: ["Drawing view", "Panels", "Change navigation", "Display"],
    export: ["Data", "Reports"],
    estimate: ["Pricing"],
  };
  for (const [name, groups] of Object.entries(labels)) {
    $("panel-" + name)
      .querySelectorAll(":scope > .group")
      .forEach((el, i) => {
        el.dataset.group = groups[i];
        el.setAttribute("role", "group");
        el.setAttribute("aria-label", groups[i]);
      });
  }
  const results = $("results"),
    compact = matchMedia("(max-width: 1100px)");
  const on = (id, fn) => ($(id).onclick = fn);
  const pressed = (id, yes) => $(id).setAttribute("aria-pressed", String(yes));
  const sample = () => !state.A && !state.B;
  let previewSide = "A",
    previews = {},
    sources = [],
    generation = 0,
    rail = !compact.matches,
    inspect = true;
  const currentSheet = () =>
    $("sheetList").querySelector('[aria-current="true"]');
  // Panel widths belong to the window, never to a saved drawing or project.
  function splitter(name, edge, min, max) {
    const handle = document.createElement("div");
    handle.className = "splitter";
    handle.tabIndex = 0;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "vertical");
    handle.setAttribute("aria-label", name + " width");
    handle.setAttribute("aria-valuemin", min);
    handle.setAttribute("aria-valuemax", max);
    handle.title =
      "Drag to resize " + name.toLowerCase() + " or double-click to reset";
    const left = edge === "left";
    const panel = () =>
      left ? $(state.results ? "navigator" : "sources") : $("review");
    const key = left ? "--railWidth" : "--inspectorWidth";
    function read() {
      return Math.round(panel().getBoundingClientRect().width);
    }
    function set(width) {
      if (width == null) $("stage").style.removeProperty(key);
      else
        $("stage").style.setProperty(
          key,
          Math.max(min, Math.min(width, max)) + "px",
        );
      handle.setAttribute("aria-valuenow", read());
    }
    let initial;
    handle.onpointerdown = (e) => {
      if (e.button !== 0) return;
      initial = { x: e.clientX, width: read() };
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    handle.onpointermove = (e) => {
      if (handle.hasPointerCapture(e.pointerId))
        set(initial.width + (left ? 1 : -1) * (e.clientX - initial.x));
    };
    handle.ondblclick = () => set(null);
    handle.onkeydown = (e) => {
      if (e.key === "Enter") set(null);
      else if (["ArrowLeft", "ArrowRight"].includes(e.key))
        set(read() + ((e.key === "ArrowRight") === left ? 12 : -12));
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    $("desk").insertAdjacentElement(left ? "beforebegin" : "afterend", handle);
    return (show) => {
      handle.hidden = !show;
      if (show) handle.setAttribute("aria-valuenow", read());
    };
  }
  const leftEdge = splitter("Thumbnails", "left", 164, 340);
  const rightEdge = splitter("Inspector", "right", 265, 420);
  function showPanels() {
    $("sources").hidden = !!state.results || !rail;
    if (state.results) ribbon.showNavigation(rail);
    for (const id of ["showRail", "railButton"]) pressed(id, rail);
    $("stage").classList.toggle("noInspector", !inspect);
    const has = !!state.results && !$("review").hidden;
    for (const id of ["inspectTool", "reopenInspector"]) {
      $(id).disabled = !has;
      pressed(id, has && inspect);
    }
    leftEdge(rail && !compact.matches);
    rightEdge(has && inspect && !compact.matches);
    $("queueTool").disabled = !state.results;
    $("reopenInspector").textContent = inspect
      ? "Hide inspector"
      : "Show inspector";
  }
  function railToggle() {
    rail = !rail;
    showPanels();
  }
  for (const id of ["showRail", "railButton", "toggleSheets"])
    on(id, railToggle);
  document.querySelector(".hideRail").onclick = railToggle;
  compact.addEventListener("change", () => {
    rail = !compact.matches;
    showPanels();
  });
  $("navigator").addEventListener("click", (e) => {
    if (compact.matches && e.target.closest("button")) {
      rail = false;
      showPanels();
    }
  });
  function toggleInspector() {
    inspect = !inspect;
    showPanels();
  }
  for (const id of ["hideInspector", "inspectTool", "reopenInspector"])
    on(id, toggleInspector);
  on("quickOpen", () => $("fileA").click());
  on("quickSave", () => $("saveSession").click());
  on("helpButton", () => $("deskHelp").showModal());
  on("quickCompare", () => {
    ribbon.select("compare");
    $("compare").click();
  });
  on("startSample", () => {
    if (sample()) $("demo").click();
    else if (!state.A || !state.B) $(!state.A ? "fileA" : "fileB").click();
    else $("quickCompare").click();
  });

  function nav() {
    const rows = [...$("sheetList").children];
    const index = state.results
      ? rows.indexOf(currentSheet())
      : previewSide === "A"
        ? 0
        : 1;
    const count = state.results ? rows.length : 2;
    $("sheetPrev").disabled = index <= 0 || (!state.results && !previews.A);
    $("sheetNext").disabled =
      index < 0 || index >= count - 1 || (!state.results && !previews.B);
    $("sheetPos").textContent = state.results
      ? index + 1 + " / " + count
      : "Revision " + previewSide;
    $("fileCaption").textContent = state.results
      ? (currentSheet()?.querySelector("strong")?.textContent || "Comparison") +
        "   /   " +
        { marked: "Marked sheet", split: "Split review", overlay: "Overlay" }[
          state.view
        ]
      : sample()
        ? "A-101   /   Workshop floor plan"
        : state[previewSide]?.file.name || "Drawing preview";
    $("previewState").textContent = state.results
      ? ""
      : sample()
        ? "Sample project"
        : "Page 1 preview";
    $("startSample").hidden = !!state.results;
    $("startSample").textContent = sample()
      ? "Compare sample"
      : !state.B
        ? "Open revised"
        : !state.A
          ? "Open previous"
          : "Compare drawings";
  }
  function step(dir) {
    if (!state.results) return showPreview(dir < 0 ? "A" : "B");
    const rows = [...$("sheetList").children];
    rows[rows.indexOf(currentSheet()) + dir]?.click();
  }
  on("sheetPrev", () => step(-1));
  on("sheetNext", () => step(1));
  function showPreview(side) {
    if (state.results) return;
    previewSide = side;
    for (const b of $("previewList").children)
      b.setAttribute("aria-current", String(b.dataset.side === side));
    const src = previews[side];
    results.replaceChildren();
    if (src) {
      const img = new Image();
      img.className = "sourceImage";
      img.alt = side === "A" ? "Previous drawing" : "Revised drawing";
      img.onload = layout;
      img.src = src;
      const frame = document.createElement("div");
      frame.className = "sourceFrame";
      frame.dataset.side = side;
      frame.append(img);
      results.append(frame);
    } else {
      const msg = document.createElement("p");
      msg.className = "empty";
      msg.textContent =
        src === null
          ? "Preview unavailable. Open Compare to check the pair."
          : "Rendering preview…";
      results.append(msg);
    }
    nav();
    resetZoom();
  }
  async function renderSource(side, source, token, button) {
    let temp;
    try {
      if (!source) {
        const file = workshopSheet(side === "B");
        temp = pdfjsLib.getDocument({
          data: await file.arrayBuffer(),
          isEvalSupported: false,
        });
      }
      const pdf = source ? source.pdf : await temp.promise;
      if (token !== generation) return;
      const { canvas } = await renderPage(pdf, 1, 1900);
      if (token !== generation) return;
      previews[side] = canvas.toDataURL("image/png");
      canvas.width = 0;
      const img = new Image();
      img.src = previews[side];
      img.alt = "";
      button.prepend(img);
    } catch (err) {
      if (token !== generation) return;
      previews[side] = null;
    } finally {
      if (temp) await temp.destroy().catch(() => {});
    }
    if (token !== generation || state.results) return;
    if (previewSide === side) showPreview(side);
    else nav();
  }
  function preview() {
    const token = ++generation;
    previews = {};
    $("previewList").replaceChildren();
    previewSide = state.B ? "B" : "A";
    sources = [state.A, state.B];
    for (const side of ["A", "B"]) {
      const src = state[side],
        button = document.createElement("button"),
        heading = document.createElement("strong"),
        info = document.createElement("span");
      button.dataset.side = side;
      heading.textContent =
        side === "A" ? "A   ·   Previous" : "B   ·   Revised";
      info.textContent = src
        ? src.file.name
        : sample()
          ? "Workshop-" + side + ".pdf"
          : "Choose drawing…";
      button.title = info.textContent;
      button.append(heading, info);
      $("previewList").append(button);
      if (!src && !sample()) {
        button.onclick = () => $("file" + side).click();
        continue;
      }
      button.onclick = () => {
        showPreview(side);
        if (compact.matches) {
          rail = false;
          showPanels();
        }
      };
      renderSource(side, src, token, button);
    }
    showPreview(previewSide);
  }

  let zoom = 1,
    fitWidth = false,
    pan = false,
    drag = null;
  function layout() {
    const visible = results.querySelector("article:not([hidden])");
    const images = visible
      ? [...visible.querySelectorAll(".drawing")]
      : [...results.querySelectorAll(".sourceImage")];
    for (const id of [
      "hand",
      "panMode",
      "fitPage",
      "fitWide",
      "minus",
      "plus",
      "magnification",
      "wide",
      "whole",
      "selectMode",
    ])
      $(id).disabled = !images.length;
    $("results").dispatchEvent(new Event("inklayout"));
    if (!images.length) return;
    const split =
      !!visible?.querySelector(".split") && results.clientWidth > 600;
    const available =
      Math.max(90, results.clientWidth - 32 - (split ? 16 : 0)) /
      (split ? 2 : 1);
    const info = visible?.querySelector(".card-head")?.offsetHeight || 0;
    const caption = visible?.querySelector(".caption");
    const height = Math.max(
      80,
      results.clientHeight -
        30 -
        info -
        (caption?.offsetHeight ? caption.offsetHeight + 7 : 0),
    );
    let width = 0;
    for (const image of images) {
      if (!image.naturalWidth) {
        image.onload = layout;
        continue;
      }
      const ratio = image.naturalWidth / image.naturalHeight;
      const base = Math.min(available, height * ratio);
      if (fitWidth) zoom = available / base;
      width = Math.round(base * zoom);
      image.style.width = width + "px";
      if (visible) image.parentElement.style.width = width + "px";
    }
    if (visible && width)
      visible.style.width =
        Math.max(results.clientWidth - 24, split ? 2 * width + 16 : width) +
        "px";
    $("percent").textContent = Math.round(zoom * 100) + "%";
    $("magnification").value = Math.round(zoom * 100);
    pressed("fitPage", !fitWidth && zoom === 1);
    pressed("fitWide", fitWidth);
  }
  new ResizeObserver(layout).observe(results);
  function resetZoom(wide = false) {
    zoom = 1;
    fitWidth = wide;
    layout();
    results.scrollTo(0, 0);
  }
  function magnify(
    next,
    x = results.clientWidth / 2,
    y = results.clientHeight / 2,
  ) {
    const target = results.querySelector(
      "article:not([hidden]) .drawing,.sourceImage",
    );
    if (!target?.naturalWidth) return;
    const origin = results.getBoundingClientRect(),
      start = target.getBoundingClientRect();
    const u = (origin.left + x - start.left) / start.width,
      v = (origin.top + y - start.top) / start.height;
    fitWidth = false;
    zoom = Math.max(0.3, Math.min(5, next));
    layout();
    const end = target.getBoundingClientRect();
    results.scrollBy(
      end.left - origin.left + end.width * u - x,
      end.top - origin.top + end.height * v - y,
    );
  }
  for (const id of ["whole", "fitPage"]) on(id, () => resetZoom());
  for (const id of ["wide", "fitWide"]) on(id, () => resetZoom(true));
  $("magnification").oninput = (e) => magnify(+e.target.value / 100);
  on("minus", () => magnify(zoom / 1.2));
  on("plus", () => magnify(zoom * 1.2));
  results.addEventListener(
    "wheel",
    (e) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        !e.target.closest(".drawingFrame,.sourceFrame")
      )
        return;
      e.preventDefault();
      const r = results.getBoundingClientRect();
      magnify(
        zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12),
        e.clientX - r.left,
        e.clientY - r.top,
      );
    },
    { passive: false },
  );
  function setPan(enabled) {
    pan = enabled;
    results.classList.toggle("panning", pan);
    pressed("selectMode", !pan);
    pressed("panMode", pan);
    pressed("hand", pan);
  }
  setPan(false);
  on("panMode", () => setPan(true));
  on("hand", () => setPan(!pan));
  on("selectMode", () => setPan(false));
  results.addEventListener("pointerdown", (e) => {
    if (
      (!pan && e.button !== 1) ||
      e.target.closest("button") ||
      e.button === 2
    )
      return;
    e.preventDefault();
    results.setPointerCapture(e.pointerId);
    drag = {
      x: e.clientX + results.scrollLeft,
      y: e.clientY + results.scrollTop,
    };
  });
  results.addEventListener("pointermove", (e) => {
    if (drag) results.scrollTo(drag.x - e.clientX, drag.y - e.clientY);
  });
  results.addEventListener("lostpointercapture", () => (drag = null));
  results.addEventListener(
    "click",
    (e) => {
      if (pan && e.target.matches(".drawing") && e.isTrusted)
        e.stopImmediatePropagation();
    },
    true,
  );

  function queue(open) {
    $("queueTable").hidden = $("queueFilter").hidden = !open;
    $("toggleQueue").setAttribute("aria-expanded", String(open));
    pressed("queueTool", open);
    if (open) populate();
  }
  function populate() {
    const locations = changeLocations(),
      filter = $("queueFilter").value;
    const fragment = document.createDocumentFragment();
    let count = 0;
    locations.forEach(({ item, index, box }, i) => {
      const decision = box.decision || "Unreviewed";
      if (filter !== "All decisions" && decision !== filter) return;
      count++;
      const tr = document.createElement("tr");
      tr.setAttribute("aria-current", String(i === state.currentChange));
      tr.dataset.index = i;
      const b = document.createElement("button");
      b.textContent = String(index + 1).padStart(2, "0");
      b.setAttribute(
        "aria-label",
        "Inspect region " + (index + 1) + " on row " + item.page,
      );
      tr.insertCell().append(b);
      for (const v of [
        item.idB || item.idA || "Row " + item.page,
        box.reviewType || box.suggestion,
        decision,
        box.ref,
        box.note,
      ]) {
        const cell = tr.insertCell();
        cell.textContent = v || "—";
        cell.title = v || "";
      }
      fragment.append(tr);
    });
    $("queueRows").replaceChildren(fragment);
    $("queueCount").textContent = count + " / " + locations.length;
  }
  $("queueRows").onclick = (e) => {
    const tr = e.target.closest("tr");
    if (!tr) return;
    inspect = true;
    ribbon.choose(+tr.dataset.index);
    $("queueRows")
      .querySelector('[aria-current="true"] button')
      ?.focus({ preventScroll: true });
  };
  $("queueFilter").onchange = populate;
  for (const id of ["queueTool", "toggleQueue"])
    on(id, () => queue($("queueTable").hidden));
  $("review").addEventListener("input", () => {
    if (!$("queueTable").hidden) queueMicrotask(populate);
  });
  let previousPage = null,
    previousFlag = -1;
  function sync() {
    if (!state.results) return;
    $("queue").hidden = false;
    nav();
    showPanels();
    if (!$("queueTable").hidden) populate();
    else $("queueCount").textContent = changeLocations().length;
    const page = currentSheet()?.dataset.page;
    const changed =
      previousFlag !== state.currentChange || previousPage !== page;

    if (previousPage !== page) resetZoom();
    else layout();
    if (changed) {
      if (zoom > 1)
        results
          .querySelector('article:not([hidden]) .pin[aria-current="true"]')
          ?.scrollIntoView({ block: "center", inline: "center" });
      $("queueRows")
        .querySelector('[aria-current="true"]')
        ?.scrollIntoView({ block: "nearest" });
    }
    previousPage = page;
    previousFlag = state.currentChange;
  }
  $("stage").addEventListener("reviewsync", sync);
  function refresh() {
    if (state.busy) return;
    $("quickCompare").disabled = $("compare").disabled;
    $("quickSave").disabled = $("saveSession").disabled;
    if (state.results) {
      generation++;
      previews = {};
      sources = [];
      $("previewList").replaceChildren();
      sync();
      return;
    }
    $("queue").hidden = true;
    queue(false);
    $("queueRows").replaceChildren();
    $("queueFilter").selectedIndex = 0;
    previousPage = null;
    previousFlag = -1;
    inspect = true;
    showPanels();
    if (
      sources[0] !== state.A ||
      sources[1] !== state.B ||
      !results.children.length
    )
      preview();
  }
  document.addEventListener("keydown", (e) => {
    if (
      e.defaultPrevented ||
      state.busy ||
      state.modal ||
      $("workspace").inert ||
      document.querySelector("dialog[open]") ||
      e.target.closest("input,textarea,select,[contenteditable]")
    )
      return;
    if (e.ctrlKey && e.key === "F1") {
      e.preventDefault();
      $("collapseRibbon").click();
      return;
    }
    if (
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      (e.target.closest('[role="tab"]') && e.key.startsWith("Arrow"))
    )
      return;
    const id = {
      h: "panMode",
      v: "selectMode",
      w: "fitWide",
      0: "fitPage",
      "+": "plus",
      "=": "plus",
      "-": "minus",
      "?": "helpButton",
      arrowleft: "previous",
      arrowright: "next",
      l: "toggleQueue",
    }[e.key.toLowerCase()];
    if (
      id &&
      !$(id).disabled &&
      (state.results || !["toggleQueue", "previous", "next"].includes(id))
    ) {
      e.preventDefault();
      $(id).click();
    }
  });
  return { refresh };
}
