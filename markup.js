// All coordinates and calibrations live in the displayed sheet's intrinsic
// pixel frame. CSS zoom, pan and device pixel ratio never enter the takeoff.
const takeoff = (() => {
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const cross = (a, b, c) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  function area(points) {
    let sum = 0;
    for (let i = 2; i < points.length; i++)
      sum += cross(points[0], points[i - 1], points[i]);
    return Math.abs(sum) / 2;
  }
  function simple(p) {
    const n = p.length,
      at = (i) => p[i % n];
    if (n < 3 || area(p) < 1) return false;
    for (let i = 0; i < n; i++) {
      const a = at(i),
        b = at(i + 1);
      if (distance(a, b) < 0.1) return false;
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = at(j),
          d = at(j + 1);
        if (
          [0, 1].some(
            (k) =>
              Math.max(a[k], b[k]) < Math.min(c[k], d[k]) ||
              Math.max(c[k], d[k]) < Math.min(a[k], b[k]),
          )
        )
          continue;
        if (
          cross(a, b, c) * cross(a, b, d) <= 0 &&
          cross(c, d, a) * cross(c, d, b) <= 0
        )
          return false;
      }
    }
    return true;
  }
  const units = ["mm", "cm", "m", "ft", "in"];
  const tools = [
    "Arrow",
    "Box",
    "Cloud",
    "Highlight",
    "Note",
    "Pen",
    "Length",
    "Path",
    "Area",
    "Count",
  ];
  const colors = [
    "#ca3026",
    "#165ba6",
    "#00765b",
    "#8446ac",
    "#c47700",
    "#273342",
  ];
  const numeric = (k) => ["Length", "Path", "Area"].includes(k);
  const ratio = (s) => s.length / distance(...s.points);
  function value(m, s) {
    if (!numeric(m.type) || !s) return null;
    if (m.type === "Area") return area(m.points) * ratio(s) ** 2;
    return (
      m.points.slice(1).reduce((v, p, i) => v + distance(m.points[i], p), 0) *
      ratio(s)
    );
  }
  function label(m, s) {
    const v = value(m, s);
    if (v === null) return m.text;
    return (
      v.toLocaleString("en-US", {
        maximumFractionDigits: s.unit === "mm" ? 1 : 3,
      }) +
      " " +
      s.unit +
      (m.type === "Area" ? "²" : "")
    );
  }
  function checked(raw, w, h) {
    const bad = () => {
      throw Error(
        "Invalid markup or calibration. Check the sheet and saved file.",
      );
    };
    if (
      !raw ||
      raw.w !== w ||
      raw.h !== h ||
      !Array.isArray(raw.marks) ||
      raw.marks.length > 2000
    )
      bad();
    function points(list, lo, hi) {
      if (!Array.isArray(list) || list.length < lo || list.length > hi) bad();
      return list.map((p) => {
        if (
          !Array.isArray(p) ||
          p.length !== 2 ||
          !p.every((x, i) => Number.isFinite(x) && x >= 0 && x <= (i ? h : w))
        )
          bad();
        return p.slice();
      });
    }
    let scale = null;
    if (raw.scale) {
      const { length, unit } = raw.scale,
        ref = points(raw.scale.points, 2, 2);
      if (
        !units.includes(unit) ||
        !Number.isFinite(length) ||
        length < 1e-6 ||
        length > 1e8 ||
        distance(...ref) < 5
      )
        bad();
      scale = { length, unit, points: ref };
      if (Number.isFinite(raw.scale.printed) && raw.scale.printed > 0)
        scale.printed = raw.scale.printed;
    }
    const marks = raw.marks.map((m) => {
      if (
        !m ||
        !tools.includes(m.type) ||
        !colors.includes(m.color) ||
        ![1, 2, 4].includes(m.weight) ||
        typeof m.text !== "string" ||
        m.text.length > 80 ||
        (numeric(m.type) && !scale)
      )
        bad();
      const { type, color, weight, text } = m;
      const single = type === "Count";
      const ps = points(
        m.points,
        single ? 1 : type === "Area" ? 3 : 2,
        single
          ? 1
          : type === "Pen"
            ? 2048
            : ["Path", "Area"].includes(type)
              ? 256
              : 2,
      );
      if (type === "Area" && !simple(ps)) bad();
      return { type, color, weight, text, points: ps };
    });
    return { w, h, scale, marks };
  }
  return {
    distance,
    area,
    simple,
    ratio,
    value,
    label,
    numeric,
    checked,
    tools,
    colors,
  };
})();
if (typeof module !== "undefined") module.exports = takeoff;

function installMarkups({ $, state, ribbon, pdfjsLib }) {
  const T = takeoff,
    results = $("results"),
    panel = $("panel-markup");
  const icons = {
    Select: "M5 3l14 10-7 1-4 7Z",
    Arrow: "M4 20L20 4M10 4h10v10",
    Box: "M3 5h18v14H3Z",
    Highlight: "M6 14L16 3l5 5-11 11ZM3 21l3-5 3 3-2 2ZM12 21h9",
    Cloud:
      "M7 6Q9 0 14 5Q20 3 19 9Q25 12 20 16Q20 22 14 19Q9 24 6 19Q0 20 3 14Q-1 8 7 6Z",
    Note: "M5 4h16v12H9l-5 5V4ZM8 8h9m-9 4h6",
    Pen: "M4 16L17 3l4 4L8 20l-5 1ZM14 6l4 4M4 16l4 4",
    Calibrate: "M3 16L16 3l5 5-13 13ZM13 6l3 3M10 9l2 2M7 12l3 3",
    Length: "M3 5v14m18-14v14M4 12h16M8 8l-4 4 4 4m8-8 4 4-4 4",
    Path: "M3 17h4v4H3zm7-14h4v4h-4zm7 9h4v4h-4zM6 17l5-10m3 0 4 5",
    Area: "M3 6l10-3 8 7-4 11-14-3ZM6 14l6-7m-2 10 7-8m-2 9 3-4",
    Count: "M9 3L6 21M17 3l-3 18M3 9h18M2 15h18",
    Undo: "M3 12l7-7M3 12l7 7M3 12h12q6 0 6 7",
    Redo: "M21 12l-7-7m7 7-7 7m7-7H9q-6 0-6 7",
    Delete: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
    Properties: "M3 4h18v16H3ZM13 4v16M16 8h2m-2 4h2",
    PDF: "M5 3h10l4 4v14H5ZM14 3v5h5M9 14l3 3 3-3m-3 3v-6",
    CSV: "M3 4h18v16H3ZM3 9h18M3 14h18M9 4v16",
  };
  const controls = {};
  for (const [name, keys] of Object.entries({
    Edit: ["Select", "Undo", "Redo", "Delete"],
    Markup: ["Arrow", "Box", "Cloud", "Highlight", "Pen", "Note"],
    Measure: ["Calibrate", "Length", "Path", "Area", "Count"],
    Sheet: ["Properties", "PDF", "CSV"],
  })) {
    const g = document.createElement("div");
    g.className = "group";
    g.dataset.group = name;
    g.setAttribute("role", "group");
    g.setAttribute("aria-label", name);
    for (const k of keys) {
      const b = document.createElement("button");
      controls[k] = b;
      b.id = "ink" + k;
      b.className = "tool";
      b.innerHTML =
        '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
        icons[k] +
        '"/></svg><span>' +
        k +
        "</span>";
      b.title =
        {
          PDF: "Save a flattened copy of this sheet",
          CSV: "Export this sheet’s takeoff and markups",
          Path: "Measure connected segments",
          Select: "Select or move a markup",
          Calibrate: "Set scale using a known dimension",
        }[k] || k;
      if (k === "PDF") b.querySelector("span").textContent = "Flat PDF";
      b.onclick = () => command(k);
      g.append(b);
    }
    panel.append(g);
  }
  // A fixed tool strip stays available while the ribbon is collapsed.
  const strip = document.createElement("nav");
  strip.id = "draftStrip";
  strip.setAttribute("aria-label", "Drawing shortcuts");
  const utilities = {
    Pointer: ["selectMode", "Select (V)"],
    Pan: ["panMode", "Pan (H)"],
    Fit: ["fitPage", "Fit page (0)"],
    Width: ["fitWide", "Fit width (W)"],
  };
  for (const k of [
    "Pointer",
    "Pan",
    "Fit",
    "Width",
    "Cloud",
    "Arrow",
    "Note",
    "Highlight",
    "Calibrate",
    "Length",
    "Area",
    "Count",
  ]) {
    const b = document.createElement("button");
    b.type = "button";
    b.id = "strip" + k;
    b.dataset.command = k;
    const utility = utilities[k];
    b.title = utility ? utility[1] : controls[k].title;
    b.setAttribute("aria-label", b.title);
    if (utility) {
      b.onclick = () => $(utility[0]).click();
      queueMicrotask(() =>
        b.append($(utility[0]).querySelector("svg").cloneNode(true)),
      );
    } else {
      b.append(controls[k].querySelector("svg").cloneNode(true));
      b.onclick = () => {
        if (!open()) {
          const collapsed = $("ribbon").hidden;
          ribbon.select("markup", false);
          if (collapsed) $("collapseRibbon").click();
        }
        command(k);
      };
    }
    strip.append(b);
  }
  $("sources").before(strip);
  const surface = document.createElement("canvas");
  surface.className = "inkSurface";
  surface.tabIndex = -1;
  surface.setAttribute("aria-label", "Sheet markup layer");
  const layers = new Map(),
    history = new Map();
  let key = "",
    layer = null,
    image = null,
    tool = "Select",
    active = -1,
    draft = null,
    moving = null,
    ghost = null,
    props = true,
    color = T.colors[0],
    weight = 2;
  const open = () => !panel.hidden;
  const empty = (w, h) => ({ w, h, marks: [], scale: null });
  const stacks = () => history.get(key);
  const clone = () => ({ ...layer, marks: layer.marks.slice() });
  const poly = () => tool === "Path" || tool === "Area";
  const current = () => layer?.marks[active];
  function cancel() {
    draft = ghost = moving = target = null;
    paint();
  }
  function snap(p, q, shift) {
    if (!shift) return q;
    return Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1])
      ? [q[0], p[1]]
      : [p[0], q[1]];
  }
  function remember() {
    const { past, future } = stacks();
    past.push(clone());
    if (past.length > 50) past.shift();
    future.length = 0;
  }
  function revise(patch) {
    if (!current()) return;
    remember();
    layer.marks[active] = { ...current(), ...patch };
    update();
  }
  function command(k) {
    if (k === "Properties") {
      props = !props;
      update();
      return;
    }
    if (!layer) return;
    cancel();
    if (k === "PDF" || k === "CSV") {
      download(k);
      return;
    }
    if (k === "Undo" || k === "Redo") {
      const { past, future } = stacks(),
        [a, b] = k === "Undo" ? [past, future] : [future, past];
      if (a.length) {
        b.push(clone());
        Object.assign(layer, a.pop());
        active = -1;
      }
    } else if (k === "Delete") {
      if (current()) {
        remember();
        layer.marks.splice(active, 1);
        active = -1;
      }
    } else {
      $("selectMode").click();
      tool = k;
      active = -1;
      if (k === "Note" || k === "Calibrate") props = true;
      $("inkText").value = "";
    }
    update();
  }
  function select(i) {
    active = i;
    tool = "Select";
    cancel();
    const m = current();
    if (m) {
      color = m.color;
      weight = m.weight;
      $("inkText").value = m.text;
    }
    update();
  }
  function hint() {
    if (!layer) return "Open a drawing or show a sheet to add markups.";
    if (results.classList.contains("panning"))
      return "Pan   ·   Press V to return to the drawing tools.";
    if (draft && poly())
      return "Click each vertex. Press Enter to finish or Esc to discard.";
    if (T.numeric(tool) && !layer.scale)
      return "Calibrate this sheet using a printed dimension before measuring.";
    return (
      {
        Select: "Drag a mark to move it or a square handle to reshape it.",
        Calibrate:
          "Drag between two dimension ticks. Hold Shift to lock the axis.",
        Note: "Drag from the detail to the note position, then type a label.",
        Count: "Click once per item. Each point adds one to the sheet count.",
        Path: "Click consecutive points. Press Enter to finish.",
        Area: "Click each corner. Press Enter to close the area.",
        Pen: "Drag to sketch. Release to finish.",
      }[tool] || "Drag to draw. Hold Shift for a horizontal or vertical line."
    );
  }
  let guide = null,
    target = null;
  async function readGeometry(g) {
    let temp;
    const { img, id } = g;
    try {
      const item = state.results?.find((r) => "sheet-" + r.page === id);
      const side = item ? (item.pageA ? "A" : "B") : id;
      const src = state[side];
      g.file = src?.file || workshopSheet(side === "B");
      if (!src)
        temp = pdfjsLib.getDocument({
          data: await g.file.arrayBuffer(),
          isEvalSupported: false,
        });
      const pdf = src?.pdf || (await temp.promise);
      const page = await pdf.getPage(item ? item.pageA || item.pageB : 1);
      if (g !== guide) return;
      g.base = drawingViewport(page, 1);
      g.factor = item?.sourceScale || img.naturalWidth / g.base.width;
      const vp = drawingViewport(page, g.factor);
      if (src?.photo || item?.matrix?.optical || item?.matrix?.scanAffine) {
        g.message = "Photo or rectified scan. Calibrate locally.";
        return;
      }
      const [ops, content] = await Promise.all([
        page.getOperatorList({ annotationMode: 0 }),
        page.getTextContent(),
      ]);
      if (g !== guide) return;
      const w = img.naturalWidth,
        h = img.naturalHeight;
      const grid = sheetPrecision.geometry(ops, vp, pdfjsLib, w, h);
      if (grid.count) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const rgba = ctx.getImageData(0, 0, w, h).data;
        c.width = 0;
        // Ignore clipped or erased paths on a blank background.
        g.visible = ([x, y]) => {
          for (
            let v = Math.max(0, Math.floor(y) - 1);
            v <= Math.min(h - 1, Math.floor(y) + 1);
            v++
          )
            for (
              let u = Math.max(0, Math.floor(x) - 1);
              u <= Math.min(w - 1, Math.floor(x) + 1);
              u++
            ) {
              const k = 4 * (v * w + u);
              if (Math.min(rgba[k], rgba[k + 1], rgba[k + 2]) < 226)
                return true;
            }
          return false;
        };
        g.grid = grid;
      }
      g.basis = item ? side + " reference · " : "";
      const printed = sheetPrecision.printed(
        sheetPrecision.runs(content.items),
      );
      if (item && item.pageA && item.pageB)
        g.message = "Aligned revisions. Check calibration manually.";
      else if (!g.grid) g.message = "No vector lines. Calibrate manually.";
      else Object.assign(g, printed);
    } catch (e) {
      g.message = "Geometry unavailable. Use manual calibration.";
      console.warn("Sheet geometry", e.message);
    } finally {
      if (temp) await temp.destroy().catch(() => {});
      g.done = true;
      if (g === guide && image === img && layer && open()) precisionPanel();
    }
  }
  function precisionPanel() {
    if (guide?.img !== image) {
      target = null;
      guide = { img: image, id: key };
      guide.ready = readGeometry(guide);
    }
    const g = guide;
    $("snapEnabled").disabled = !g.grid;
    $("snapStatus").textContent = !g.done
      ? "Reading sheet geometry…"
      : g.grid
        ? g.basis +
          (g.grid.limited ? "Partial index · " : "") +
          ($("snapEnabled").checked
            ? "Endpoints, midpoints and crossings · Alt bypasses"
            : "Snapping off")
        : "No snap targets";
    $("snapStatus").title = g.grid ? g.grid.count + " indexed segments" : "";
    $("useScale").hidden = !g.ratio || layer.scale?.printed === g.ratio;
    $("useScale").textContent =
      (layer.scale ? "Replace with " : "Use printed ") + "1:" + (g.ratio || "");
    if (!layer.scale && g.message) $("scaleWarning").textContent = g.message;
    $("editablePdf").disabled = !layer.marks.length || g.busy || !g.done;
    $("exportNotice").textContent =
      g.notice ||
      (state.results
        ? "Current view · raster background"
        : "One page · original PDF content may include hidden data. Prior comments excluded.");
  }
  $("snapEnabled").onchange = () => {
    target = null;
    update();
  };
  $("useScale").onclick = () => {
    if (!guide?.ratio || guide.img !== image) return;
    if (
      layer.scale &&
      !confirm(
        "Replace this calibration and recalculate all measurements on the sheet?",
      )
    )
      return;
    try {
      const s = sheetPrecision.reference(guide, layer.w, guide.factor);
      remember();
      layer.scale = s;
      command("Length");
    } catch (e) {
      $("inkHint").textContent = e.message;
    }
  };
  $("editablePdf").onclick = async () => {
    if (!layer || !guide || guide.busy || !layer.marks.length) return;
    const g = guide,
      snapshot = clone(),
      review = !!state.results;
    g.busy = true;
    g.notice = "Creating PDF…";
    precisionPanel();
    try {
      const bytes = await editableSheet({
        g,
        layer: snapshot,
        review,
        label: T.label,
      });
      const a = document.createElement("a");
      a.download = "Readline-" + g.id + "-editable.pdf";
      a.href = URL.createObjectURL(
        new Blob([bytes], { type: "application/pdf" }),
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      g.notice =
        "Export prepared · " +
        snapshot.marks.length +
        " annotations. Measurements are static in other readers.";
    } catch (e) {
      g.notice = "Export failed · " + e.message;
    } finally {
      g.busy = false;
      if (guide === g && image === g.img && layer) precisionPanel();
    }
  };

  function update() {
    const enabled = open() && !!layer;
    const panning = results.classList.contains("panning");
    for (const b of strip.children) {
      const k = b.dataset.command;
      b.disabled = !layer;
      b.classList.toggle(
        "chosen",
        panning
          ? k === "Pan"
          : !enabled || tool === "Select"
            ? k === "Pointer"
            : tool === k,
      );
    }
    $("stage").classList.toggle("marking", enabled && props);
    $("inkPanel").hidden = !enabled || !props;
    $("inkMode").textContent = results.classList.contains("panning")
      ? "Pan"
      : tool;
    $("inkBar").hidden = !open();
    $("inkHint").textContent = hint();
    $("inkDone").hidden = !draft || !poly();
    $("inkCancel").hidden = !draft;
    surface.classList.toggle("editing", enabled);
    surface.style.cursor = tool === "Select" ? "default" : "crosshair";
    for (const [k, b] of Object.entries(controls)) {
      b.disabled =
        !layer ||
        (k === "Delete" && !current()) ||
        (k === "Undo" && !stacks().past.length) ||
        (k === "Redo" && !stacks().future.length);
      b.classList.toggle("active", k === tool || (k === "Properties" && props));
      if (
        T.tools.includes(k) ||
        ["Select", "Properties", "Calibrate"].includes(k)
      )
        b.setAttribute("aria-pressed", String(b.classList.contains("active")));
    }
    if (!enabled) return paint();
    $("inkCaption").firstChild.textContent =
      current()?.type === "Note" || tool === "Note" ? "Note " : "Label ";
    const s = layer.scale;
    $("inkWeight").value = weight;
    for (const c of $("inkColors").children)
      c.setAttribute("aria-pressed", String(c.dataset.color === color));
    $("inkScale").textContent = s
      ? s.printed
        ? "Printed 1:" + s.printed
        : Number(s.length) + " " + s.unit + " reference"
      : "Scale not set";
    $("scaleWarning").textContent =
      (state.results ? "Aligned review sheet. " : "First page preview. ") +
      (s
        ? "Verify against a second dimension. Scale applies to this sheet only."
        : "Use one known length for a single-scale drawing.");
    precisionPanel();
    $("inkRows").replaceChildren();
    let counts = 0;
    layer.marks.forEach((m, i) => {
      const row = document.createElement("button");
      row.style.setProperty("--swatch", m.color);
      const title = document.createElement("strong"),
        detail = document.createElement("span");
      title.textContent = m.type === "Count" ? "Count " + ++counts : m.type;
      detail.textContent = T.label(m, s) || "—";
      row.append(title, detail);
      row.setAttribute("aria-current", String(i === active));
      row.onclick = () => {
        select(i);
        focusMark(m);
      };
      $("inkRows").append(row);
    });
    $("markTotal").textContent =
      layer.marks.length + (counts ? " · " + counts + " counted" : "");
    paint();
  }
  function focusMark(m) {
    const r = surface.getBoundingClientRect(),
      view = results.getBoundingClientRect(),
      [x, y] = m.points[0];
    results.scrollBy(
      r.left - view.left + (r.width * x) / layer.w - view.width / 2,
      r.top - view.top + (r.height * y) / layer.h - view.height / 2,
    );
  }
  function attach() {
    const card = results.querySelector("article:not([hidden])"),
      frame = card
        ? [...card.querySelectorAll(".drawingFrame")].at(-1)
        : results.querySelector(".sourceFrame");
    const img = frame?.querySelector("img");
    if (!img?.naturalWidth) {
      if (img) img.addEventListener("load", attach, { once: true });
      surface.remove();
      image = layer = null;
      key = "";
      cancel();
      update();
      return;
    }
    const id = card ? card.id : frame.dataset.side;
    if (image === img && layer && key === id) return;
    cancel();
    key = id;
    image = img;
    active = -1;
    if (!layers.has(key)) {
      layers.set(key, empty(img.naturalWidth, img.naturalHeight));
      history.set(key, { past: [], future: [] });
    }
    layer = layers.get(key);
    surface.width = layer.w;
    surface.height = layer.h;
    frame.append(surface);
    update();
  }
  results.addEventListener("inklayout", attach);
  $("setup").addEventListener("tooltab", () => {
    cancel();
    active = -1;
    tool = "Select";
    attach();
    update();
  });
  $("inkClose").onclick = () => command("Properties");
  $("setScale").onclick = () => command("Calibrate");
  $("inkDone").onclick = () => finish();
  $("inkCancel").onclick = () => {
    cancel();
    update();
  };
  $("scaleCancel").onclick = () => $("scaleBox").close();
  $("scaleBox").onclose = () => {
    cancel();
    update();
  };
  $("scaleForm").onsubmit = (e) => {
    e.preventDefault();
    if (!layer || !draft) return;
    remember();
    layer.scale = {
      points: draft.points,
      length: $("scaleValue").valueAsNumber,
      unit: $("scaleUnit").value,
    };
    $("scaleBox").close();
    command("Length");
  };
  for (const [i, c] of T.colors.entries()) {
    const b = document.createElement("button");
    b.dataset.color = c;
    b.style.background = c;
    b.title = ["Red", "Blue", "Green", "Violet", "Ochre", "Graphite"][i];
    b.setAttribute("aria-label", b.title);
    b.onclick = () => {
      color = c;
      revise({ color });
      update();
    };
    $("inkColors").append(b);
  }
  $("inkWeight").onchange = (e) => {
    weight = +e.target.value;
    revise({ weight });
  };
  $("inkText").onchange = (e) => revise({ text: e.target.value.trim() });
  $("inkText").onkeydown = (e) => {
    if (e.key === "Enter") e.target.blur();
  };
  for (const id of ["selectMode", "panMode", "hand"])
    $(id).addEventListener("click", () => {
      if (open()) {
        cancel();
        tool = "Select";
      }
      update();
    });
  function draw(ctx, l, live = false) {
    const u = Math.max(l.w, l.h) / 1050;
    function path(points, close = false) {
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const p of points.slice(1)) ctx.lineTo(...p);
      if (close) ctx.closePath();
    }
    function tag(p, str, bg) {
      if (!str) return;
      ctx.font = "bold " + 13 * u + "px Arial, sans-serif";
      ctx.textBaseline = "middle";
      const w = Math.min(ctx.measureText(str).width + 12 * u, l.w * 0.9),
        h = 20 * u;
      const x = Math.max(0, Math.min(l.w - w, p[0] - w / 2)),
        y = Math.max(0, Math.min(l.h - h, p[1] - h / 2));
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "white";
      ctx.fillText(str, x + 6 * u, y + h / 2, w - 12 * u);
    }

    let count = 0;
    function mark(m, selected = false) {
      const ps = m.points,
        [a, b = a] = ps,
        end = ps.at(-1),
        t = m.type,
        c = m.color;
      const x = Math.min(a[0], b[0]),
        y = Math.min(a[1], b[1]),
        w = Math.abs(b[0] - a[0]),
        h = Math.abs(b[1] - a[1]);
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle = c;
      ctx.lineWidth = m.weight * u;
      ctx.lineJoin = ctx.lineCap = "round";
      if (t === "Box" || t === "Highlight") {
        if (t === "Highlight") {
          ctx.globalAlpha = 0.26;
          ctx.fillRect(x, y, w, h);
          ctx.globalAlpha = 1;
        } else ctx.strokeRect(x, y, w, h);
      } else if (t === "Cloud") {
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (const [dx, dy, sx, sy] of [
          [w, 0, x, y],
          [0, h, x + w, y],
          [-w, 0, x + w, y + h],
          [0, -h, x, y + h],
        ]) {
          const n = Math.max(1, Math.round(Math.hypot(dx, dy) / (13 * u)));
          for (let i = 1; i <= n; i++)
            ctx.quadraticCurveTo(
              sx + ((i - 0.5) * dx + 0.68 * dy) / n,
              sy + ((i - 0.5) * dy - 0.68 * dx) / n,
              sx + (i * dx) / n,
              sy + (i * dy) / n,
            );
        }
        ctx.closePath();
        ctx.stroke();
      } else if (t === "Count") {
        ctx.beginPath();
        ctx.arc(...a, 11 * u, 0, 2 * Math.PI);
        ctx.fill();
        ctx.strokeStyle = "white";
        ctx.lineWidth = 1.4 * u;
        ctx.stroke();
        ctx.fillStyle = "white";
        ctx.font = "bold " + 12 * u + "px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(++count, ...a, 17 * u);
      } else {
        path(ps, t === "Area");
        if (t === "Area") {
          ctx.globalAlpha = 0.12;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.stroke();
        if (t === "Arrow" || t === "Note") {
          const [tip, base] = t === "Arrow" ? [b, a] : [a, b],
            ang = Math.atan2(tip[1] - base[1], tip[0] - base[0]);
          path(
            [
              tip,
              ...[-0.36, 0.36].map((d) => [
                tip[0] - 12 * u * Math.cos(ang + d),
                tip[1] - 12 * u * Math.sin(ang + d),
              ]),
            ],
            true,
          );
          ctx.fill();
        }
        if (T.numeric(t) || t === "Calibrate") {
          for (const p of ps) {
            ctx.fillStyle = "white";
            ctx.beginPath();
            ctx.arc(...p, 3 * u, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          const mid = ps.reduce(
            (q, p) => [q[0] + p[0] / ps.length, q[1] + p[1] / ps.length],
            [0, 0],
          );
          tag(
            [mid[0], mid[1] - (t === "Area" ? 0 : 14 * u)],
            T.label(m, l.scale),
            c,
          );
        }
      }
      if (t === "Note") tag(end, m.text || "Note", c);
      if (selected) {
        ctx.lineWidth = 1 * u;
        ctx.strokeStyle = "#0966ba";
        ctx.fillStyle = "white";
        for (const p of t === "Pen" ? [a, end] : ps) {
          ctx.fillRect(p[0] - 4 * u, p[1] - 4 * u, 8 * u, 8 * u);
          ctx.strokeRect(p[0] - 4 * u, p[1] - 4 * u, 8 * u, 8 * u);
        }
      }
      ctx.restore();
    }
    l.marks.forEach((m, i) =>
      mark(
        live && moving?.index === i ? moving.mark : m,
        live && open() && i === active,
      ),
    );
    if (live && draft)
      mark(ghost ? { ...draft, points: [...draft.points, ghost] } : draft);
  }
  function paint() {
    if (!layer) return;
    const ctx = surface.getContext("2d");
    ctx.clearRect(0, 0, layer.w, layer.h);
    draw(ctx, layer, true);
    if (target && open()) {
      const factor = layer.w / surface.getBoundingClientRect().width;
      ctx.save();
      ctx.translate(...target.point);
      ctx.scale(factor, factor);
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#006b61";
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (target.kind === "Endpoint") ctx.rect(-5, -5, 10, 10);
      else if (target.kind === "Midpoint") {
        ctx.moveTo(0, -7);
        ctx.lineTo(7, 5);
        ctx.lineTo(-7, 5);
        ctx.closePath();
      } else {
        ctx.moveTo(-6, -6);
        ctx.lineTo(6, 6);
        ctx.moveTo(6, -6);
        ctx.lineTo(-6, 6);
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      $("inkMode").textContent = tool + " · " + target.kind;
    }
  }
  const clamp = (x, max) => Math.max(0, Math.min(max, x));
  function point(e) {
    const r = surface.getBoundingClientRect();
    const raw = [
      clamp(((e.clientX - r.left) * layer.w) / r.width, layer.w),
      clamp(((e.clientY - r.top) * layer.h) / r.height, layer.h),
    ];
    if (target) $("inkMode").textContent = tool;
    target = null;
    if (
      !e.altKey &&
      $("snapEnabled").checked &&
      guide?.img === image &&
      guide.grid &&
      tool !== "Pen" &&
      (tool !== "Select" || moving?.handle >= 0)
    ) {
      target = guide.grid.nearest(
        raw,
        Math.min(80, (8 * layer.w) / r.width),
        guide.visible,
      );
      if (
        target &&
        e.shiftKey &&
        draft &&
        (poly() || ["Arrow", "Length", "Calibrate"].includes(tool)) &&
        T.distance(
          snap(
            poly() ? draft.points.at(-1) : draft.points[0],
            target.point,
            true,
          ),
          target.point,
        ) > 0.01
      )
        target = null;
    }
    return target?.point || raw;
  }
  function hit(p) {
    const tol = (9 * layer.w) / surface.getBoundingClientRect().width;
    return layer.marks.findLastIndex((m) => {
      const [a, b = a] = m.points;
      if (["Highlight", "Cloud", "Box"].includes(m.type))
        return [0, 1].every(
          (k) =>
            p[k] >= Math.min(a[k], b[k]) - tol &&
            p[k] <= Math.max(a[k], b[k]) + tol,
        );
      return m.points.some((v, i) => {
        if (!i && m.type !== "Area") return T.distance(p, v) < tol;
        const q = m.points.at(i - 1),
          dx = v[0] - q[0],
          dy = v[1] - q[1];
        const t = clamp(
          ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / (dx * dx + dy * dy || 1),
          1,
        );
        return T.distance(p, [q[0] + t * dx, q[1] + t * dy]) < tol;
      });
    });
  }
  function finish() {
    if (!draft) return;
    const points = draft.points;
    if (points.length < (tool === "Count" ? 1 : tool === "Area" ? 3 : 2))
      return;
    if (tool === "Area" && !T.simple(points)) {
      $("inkHint").textContent =
        "Area edges cross or overlap. Backspace removes the last corner.";
      return;
    }
    if (layer.marks.length >= 2000) {
      cancel();
      $("inkHint").textContent =
        "Sheet limit reached. Export before continuing.";
      return;
    }
    remember();
    layer.marks.push(draft);
    draft = ghost = null;
    active = layer.marks.length - 1;
    if (tool === "Note") {
      select(active);
      $("inkText").focus();
      $("inkText").select();
    } else update();
  }
  surface.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    e.stopPropagation();
    surface.focus({ preventScroll: true });
    let p = point(e);
    if (tool === "Select") {
      const m = current();
      const handle =
        m && !["Pen", "Count"].includes(m.type)
          ? m.points.findIndex(
              (q) => T.distance(q, p) < (8 * layer.w) / surface.clientWidth,
            )
          : -1;
      const i = handle >= 0 ? active : hit(p);
      select(i);
      if (i >= 0) {
        surface.setPointerCapture(e.pointerId);
        moving = { index: i, p, mark: current(), handle };
      }
      return;
    }
    if (T.numeric(tool) && !layer.scale) {
      command("Calibrate");
      $("inkHint").textContent = "Set scale first. Drag along a known length.";
      return;
    }
    if (poly() && draft) {
      const ps = draft.points;
      p = snap(ps.at(-1), p, e.shiftKey);
      if (
        tool === "Area" &&
        ps.length >= 3 &&
        T.distance(p, ps[0]) < (7 * layer.w) / surface.clientWidth
      ) {
        finish();
        return;
      }
      if (
        T.distance(ps.at(-1), p) > (2 * layer.w) / surface.clientWidth &&
        ps.length < 256
      )
        ps.push(p);
      ghost = null;
      update();
      return;
    }
    draft = {
      type: tool,
      points: [p],
      text: $("inkText").value.trim(),
      weight,
      color,
    };
    active = -1;
    if (tool === "Count") return finish();
    if (!poly()) surface.setPointerCapture(e.pointerId);
    update();
  };
  function move(e) {
    if (!e.isPrimary || !layer || !open() || $("scaleBox").open) return;
    const previous = target,
      p = point(e);
    if (!draft && !moving) {
      if (previous || target) paint();
      return;
    }
    if (moving) {
      const m = current(),
        delta = [0, 1].map((k) => {
          const coords = m.points.map((q) => q[k]);
          return Math.max(
            -Math.min(...coords),
            Math.min(
              p[k] - moving.p[k],
              (k ? layer.h : layer.w) - Math.max(...coords),
            ),
          );
        });
      moving.mark = {
        ...m,
        points: m.points.map((q, i) =>
          moving.handle >= 0
            ? i === moving.handle
              ? p
              : q
            : [q[0] + delta[0], q[1] + delta[1]],
        ),
      };
    } else if (draft && !$("scaleBox").open) {
      const ps = draft.points;
      if (poly()) ghost = snap(ps.at(-1), p, e.shiftKey);
      else if (tool === "Pen") {
        if (ps.length < 2048 && T.distance(ps.at(-1), p) > 1) ps.push(p);
      } else
        ps[1] = snap(
          ps[0],
          p,
          e.shiftKey && ["Arrow", "Length", "Calibrate"].includes(tool),
        );
    } else return;
    paint();
  }
  surface.onpointermove = move;
  surface.onpointerleave = () => {
    if (!moving && !draft && target) {
      target = null;
      $("inkMode").textContent = tool;
      paint();
    }
  };
  surface.onpointercancel = () => {
    cancel();
    update();
  };
  surface.ondblclick = () => {
    if (poly()) finish();
  };
  surface.onpointerup = (e) => {
    if (
      e.button !== 0 ||
      !e.isPrimary ||
      poly() ||
      !surface.hasPointerCapture(e.pointerId)
    )
      return;
    move(e);
    if (moving) {
      const { type, points } = moving.mark;
      if (
        (type === "Area" && !T.simple(points)) ||
        (type === "Length" && T.distance(...points) < 0.5)
      ) {
        moving = null;
        paint();
        $("inkHint").textContent =
          "Invalid measurement. Kept the original shape.";
        return;
      }
      if (T.distance(moving.p, point(e)) > 0.1) {
        remember();
        layer.marks[moving.index] = moving.mark;
      }
      moving = null;
      update();
      return;
    }
    if (!draft) return;
    const [a, b = a] = draft.points;
    if (
      T.distance(a, b) < (tool === "Calibrate" ? 5 : 0.5) ||
      (["Cloud", "Highlight", "Box"].includes(tool) &&
        Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) < 1)
    ) {
      cancel();
      update();
      $("inkHint").textContent = "Drag farther apart to place the mark.";
      return;
    }
    if (tool === "Calibrate") {
      $("scaleChange").textContent = layer.scale
        ? "This recalculates all measurements on this sheet."
        : "";
      $("scaleValue").value = "";
      $("scaleBox").showModal();
      return;
    }
    finish();
  };
  document.addEventListener("keydown", (e) => {
    if (
      !open() ||
      !layer ||
      state.busy ||
      $("workspace").inert ||
      document.querySelector("dialog[open]") ||
      e.target.closest("input,textarea,select,[contenteditable]")
    )
      return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && ["z", "y"].includes(k))
      command(k === "y" || e.shiftKey ? "Redo" : "Undo");
    else if (k === "escape") command("Select");
    else if (k === "enter" && poly() && draft && !e.target.closest("button"))
      finish();
    else if (k === "backspace" && poly() && draft) {
      draft.points.pop();
      if (!draft.points.length) cancel();
      update();
    } else if (k === "delete" && current()) command("Delete");
    else return;
    e.preventDefault();
  });
  // A standalone layer is bound to the exact displayed raster. Reject
  // a different source, transform, zoom-independent raster size, or view.
  async function layerFile(file) {
    if (!image || !layer || state.busy) return;
    const src = image.src,
      original = layer,
      id = key;
    try {
      const digest = await sheetDigest(src);
      const pdf = file && /\.pdf$/i.test(file.name);
      const limit = pdf ? 128 : 16;
      if (file && file.size > limit * 1024 * 1024)
        throw Error("Layer exceeds " + limit + " MB.");
      const saved = !file
        ? null
        : pdf
          ? await readPdfLayer(file, digest)
          : JSON.parse(await file.text());
      if (image?.src !== src || layer !== original || id !== key) return;
      if (file) {
        if (saved?.format !== "readline-layer/1" || saved.digest !== digest)
          throw Error("Open the same sheet, view and detail level first.");
        const validated = T.checked(saved.layer, layer.w, layer.h);
        if (
          used(layer) &&
          !confirm("Replace this sheet’s current markups and calibration?")
        )
          return;
        remember();
        Object.assign(layer, validated);
        select(-1);
        $("inkHint").textContent =
          "Layer loaded. Check the reference length before measuring.";
      } else {
        const blob = new Blob(
          [JSON.stringify({ format: "readline-layer/1", digest, layer })],
          { type: "application/json" },
        );
        if (blob.size > 16 * 1024 * 1024) throw Error("Layer exceeds 16 MB.");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "Readline-" + id + "-layer.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }
    } catch (e) {
      $("inkHint").textContent = "Layer error · " + e.message;
    }
  }
  $("saveLayer").onclick = () => layerFile(null);
  $("loadLayer").onclick = () => $("layerFile").click();
  $("layerFile").onchange = (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f) layerFile(f);
  };
  function composite(img, l) {
    const canvas = document.createElement("canvas");
    canvas.width = l.w;
    canvas.height = l.h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, l.w, l.h);
    draw(ctx, l);
    return canvas;
  }
  async function flatten(item, src) {
    const l = layers.get("sheet-" + item.page);
    if (!l?.marks.length || !src) return src;
    const img = new Image();
    img.src = src;
    await img.decode();
    return composite(img, l).toDataURL("image/jpeg", 0.97);
  }
  function download(kind) {
    const name = "Readline-" + key;
    if (kind === "PDF") {
      const { w, h } = layer;
      const doc = new window.jspdf.jsPDF({
        unit: "pt",
        format: [w, h],
        orientation: w > h ? "landscape" : "portrait",
      });
      doc.addImage(
        composite(image, layer).toDataURL("image/jpeg", 0.97),
        "JPEG",
        0,
        0,
        w,
        h,
      );
      doc.save(name + ".pdf");
      return;
    }
    const rows = [
      [
        "Sheet",
        "Item",
        "Type",
        "Label",
        "Quantity",
        "Unit",
        "Calibration",
        "Reference pixels",
      ],
    ];
    const s = layer.scale;
    layer.marks.forEach((m, i) =>
      rows.push([
        $("fileCaption").textContent,
        i + 1,
        m.type,
        m.text,
        m.type === "Count"
          ? 1
          : T.numeric(m.type)
            ? Number(T.value(m, s).toFixed(6))
            : "",
        m.type === "Count"
          ? "ea"
          : T.numeric(m.type)
            ? s.unit + (m.type === "Area" ? "²" : "")
            : "",
        s ? s.length + " " + s.unit : "",
        s ? T.distance(...s.points) : "",
      ]),
    );
    const text = rows
      .map((row) =>
        row
          .map(
            (x) =>
              '"' +
              (/^[\s]*[=+@-]/.test(String(x)) ? "'" : "") +
              String(x).replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const link = document.createElement("a");
    link.download = name + ".csv";
    link.href = URL.createObjectURL(
      new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const used = (l) => !!l.scale || l.marks.length > 0;
  function save() {
    return state.results
      .filter((item) => {
        const l = layers.get("sheet-" + item.page);
        return l && used(l);
      })
      .map((item) => ({
        page: item.page,
        ...layers.get("sheet-" + item.page),
      }));
  }
  function validate(raw = []) {
    if (!Array.isArray(raw) || raw.length > state.results.length)
      throw Error("Invalid markup sheet list.");
    const checked = new Map();
    for (const m of raw) {
      const sheet = state.results.find((r) => r.page === m?.page),
        id = "sheet-" + m?.page;
      if (!sheet || checked.has(id))
        throw Error("Unknown or duplicate markup sheet.");
      checked.set(id, T.checked(m, sheet.w, sheet.h));
    }
    return checked;
  }
  function reset() {
    guide = target = null;
    layers.clear();
    history.clear();
    key = "";
    layer = image = null;
    active = -1;
    tool = "Select";
    surface.remove();
    cancel();
    update();
  }
  function restore(data) {
    reset();
    for (const [id, l] of data) {
      layers.set(id, l);
      history.set(id, { past: [], future: [] });
    }
    attach();
  }
  return {
    save,
    validate,
    restore,
    reset,
    flatten,
    hasWork: () => [...layers.values()].some(used),
  };
}
