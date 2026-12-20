function longLineMask(mask, w, h) {
  const out = new Uint8Array(mask.length),
    minH = Math.max(110, Math.floor(w * 0.14)),
    minV = Math.max(75, Math.floor(h * 0.18));
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      if (x < w && mask[y * w + x]) {
        if (start < 0) start = x;
      } else if (start >= 0) {
        if (x - start >= minH)
          for (let q = start; q < x; q++) out[y * w + q] = 1;
        start = -1;
      }
    }
  }
  for (let x = 0; x < w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      if (y < h && mask[y * w + x]) {
        if (start < 0) start = y;
      } else if (start >= 0) {
        if (y - start >= minV)
          for (let q = start; q < y; q++) out[q * w + x] = 1;
        start = -1;
      }
    }
  }
  return out;
}
function distance(mask, w, h, max) {
  const far = max + 1,
    out = new Uint8Array(mask.length);
  out.fill(far);
  for (let i = 0; i < out.length; i++) if (mask[i]) out[i] = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!out[i]) continue;
      let v = out[i];
      if (x && out[i - 1] + 1 < v) v = out[i - 1] + 1;
      if (y && out[i - w] + 1 < v) v = out[i - w] + 1;
      if (x && y && out[i - w - 1] + 1 < v) v = out[i - w - 1] + 1;
      if (x + 1 < w && y && out[i - w + 1] + 1 < v) v = out[i - w + 1] + 1;
      out[i] = Math.min(v, far);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!out[i]) continue;
      let v = out[i];
      if (x + 1 < w && out[i + 1] + 1 < v) v = out[i + 1] + 1;
      if (y + 1 < h && out[i + w] + 1 < v) v = out[i + w] + 1;
      if (x + 1 < w && y + 1 < h && out[i + w + 1] + 1 < v)
        v = out[i + w + 1] + 1;
      if (x && y + 1 < h && out[i + w - 1] + 1 < v) v = out[i + w - 1] + 1;
      out[i] = Math.min(v, far);
    }
  return out;
}
function compareInk(
  a,
  b,
  lineA,
  lineB,
  w,
  h,
  roi,
  sensitivity = 6,
  standard = false,
) {
  // Standard has half the linear resolution of High. At the default setting
  // a 2 px tolerance would erase fine bends still visible in the export.
  const radius =
      sensitivity >= 8 || (standard && sensitivity >= 6)
        ? 1
        : sensitivity <= 3
          ? 3
          : 2,
    wireRadius = Math.max(6, radius + 3),
    da = distance(a, w, h, wireRadius),
    db = distance(b, w, h, wireRadius),
    oldOnly = new Uint8Array(w * h),
    newOnly = new Uint8Array(w * h),
    all = new Uint8Array(w * h);
  const rx = roi ? Math.floor(roi.x * w) : 0,
    ry = roi ? Math.floor(roi.y * h) : 0,
    rw = roi ? Math.ceil(roi.w * w) : w,
    rh = roi ? Math.ceil(roi.h * h) : h;
  for (let y = ry; y < Math.min(h, ry + rh); y++)
    for (let x = rx; x < Math.min(w, rx + rw); x++) {
      const i = y * w + x;
      if (a[i] && db[i] > (lineA[i] ? wireRadius : radius)) {
        oldOnly[i] = 1;
        all[i] = 1;
      }
      if (b[i] && da[i] > (lineB[i] ? wireRadius : radius)) {
        newOnly[i] = 1;
        all[i] = 1;
      }
    }
  return { all, oldOnly, newOnly };
}
function bridge(mark, w, h) {
  const out = new Uint8Array(mark);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (mark[i]) continue;
      if (
        (mark[i - 1] && mark[i + 1]) ||
        (mark[i - w] && mark[i + w]) ||
        (mark[i - w - 1] && mark[i + w + 1]) ||
        (mark[i - w + 1] && mark[i + w - 1])
      )
        out[i] = 1;
    }
  return out;
}
function flagDrift(changes, w, h) {
  for (const box of changes) {
    const density = box.pixels / (box.w * box.h),
      thinWide = box.w > w * 0.42 && box.h < h * 0.12 && density < 0.17,
      thinTall = box.h > h * 0.42 && box.w < w * 0.12 && density < 0.17,
      wholeSheet = box.w > w * 0.75 && box.h > h * 0.75 && density < 0.055;
    box.drift = thinWide || thinTall || wholeSheet;
  }
  return changes;
}
// Fine CAD text such as a revision description can be only a few rendered pixels wide.
// Build components on a 3 px grid, then tighten every result to the real changed ink.
// This avoids both missed title-block text and boxes floating over blank cell padding.
const FINE_CELL = 3,
  FINE_MIN_PIXELS = 2,
  FINE_PAD = 2;
function mergeTightChanges(boxes) {
  if (boxes.length > 3000)
    throw new Error(
      "Too many separate marks. Check alignment or select a smaller comparison window.",
    );
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j],
          gapX = Math.max(
            0,
            Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w),
          ),
          gapY = Math.max(
            0,
            Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h),
          );
        if ((gapX <= 14 && gapY <= 4) || (gapY <= 8 && gapX <= 4)) {
          const x = Math.min(a.x, b.x),
            y = Math.min(a.y, b.y),
            right = Math.max(a.x + a.w, b.x + b.w),
            bottom = Math.max(a.y + a.h, b.y + b.h);
          boxes[i] = {
            x,
            y,
            w: right - x,
            h: bottom - y,
            pixels: a.pixels + b.pixels,
          };
          boxes.splice(j, 1);
          changed = true;
          break outer;
        }
      }
  }
  return boxes;
}
function changesFromMask(diff, w, h) {
  const gw = Math.ceil(w / FINE_CELL),
    gh = Math.ceil(h / FINE_CELL),
    counts = new Uint16Array(gw * gh);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (diff[y * w + x])
        counts[((y / FINE_CELL) | 0) * gw + ((x / FINE_CELL) | 0)]++;
  let mark = new Uint8Array(gw * gh);
  for (let i = 0; i < mark.length; i++) if (counts[i]) mark[i] = 1;
  mark = bridge(mark, gw, gh);
  const seen = new Uint8Array(mark.length),
    queue = new Int32Array(mark.length),
    out = [];
  for (let start = 0; start < mark.length; start++) {
    if (!mark[start] || seen[start]) continue;
    let head = 0,
      tail = 0,
      cx0 = gw,
      cy0 = gh,
      cx1 = 0,
      cy1 = 0;
    queue[tail++] = start;
    seen[start] = 1;
    while (head < tail) {
      const i = queue[head++],
        x = i % gw,
        y = (i / gw) | 0;
      cx0 = Math.min(cx0, x);
      cx1 = Math.max(cx1, x);
      cy0 = Math.min(cy0, y);
      cy1 = Math.max(cy1, y);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx,
            yy = y + dy,
            ni = yy * gw + xx;
          if (
            xx >= 0 &&
            yy >= 0 &&
            xx < gw &&
            yy < gh &&
            mark[ni] &&
            !seen[ni]
          ) {
            seen[ni] = 1;
            queue[tail++] = ni;
          }
        }
    }
    let x0 = w,
      y0 = h,
      x1 = -1,
      y1 = -1,
      pixels = 0;
    for (let y = cy0 * FINE_CELL; y < Math.min(h, (cy1 + 1) * FINE_CELL); y++)
      for (let x = cx0 * FINE_CELL; x < Math.min(w, (cx1 + 1) * FINE_CELL); x++)
        if (diff[y * w + x]) {
          pixels++;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (pixels >= FINE_MIN_PIXELS) {
      const left = Math.max(0, x0 - FINE_PAD),
        top = Math.max(0, y0 - FINE_PAD),
        right = Math.min(w, x1 + 1 + FINE_PAD),
        bottom = Math.min(h, y1 + 1 + FINE_PAD);
      out.push({ x: left, y: top, w: right - left, h: bottom - top, pixels });
    }
  }
  return mergeTightChanges(out).sort((a, b) => b.pixels - a.pixels);
}
function parsePages(value, max) {
  const raw = value.trim();
  if (!raw || /^all$/i.test(raw))
    return Array.from({ length: max }, (_, i) => i + 1);
  const pages = new Set();
  for (const part of raw.split(",")) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) return [];
    const start = Number(match[1]),
      end = Number(match[2] ?? match[1]);
    if (start < 1 || end < start || end > max) return [];
    for (let i = start; i <= end; i++) pages.add(i);
  }
  return [...pages].sort((a, b) => a - b);
}
function csvEscape(value) {
  let text = String(value ?? "");
  if (/^\s*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
// Conservative sheet identifiers. Return no suggestion when references compete.
function drawingId(label, strings) {
  const clean = (s) =>
    String(s || "")
      .toUpperCase()
      .replace(/[‐‑–—]/g, "-")
      .trim();
  const code = /^[A-Z]{1,4}[-.]?\d{3,5}(?:\.\d{1,3})?[A-Z]?$/;
  const pdfLabel = clean(label);
  if (code.test(pdfLabel)) return pdfLabel;
  const ids = new Set();
  for (const s of strings) {
    const words = clean(s)
      .replace(/\s*-\s*/g, "-")
      .split(/[\s,;|:/()]+/);
    for (const word of words) if (code.test(word)) ids.add(word);
    if (ids.size > 1) return "";
  }
  return [...ids][0] || "";
}
// Match the printed plan index AND sheet ordinal. A cross-reference or a
// dimension elsewhere on the page cannot supply a title block identifier.
// null = no such layout; empty string = layout found but unsafe to infer.
function indexedSheetId(runs) {
  const band = runs.filter(
    (t) => !t.rotated && t.l > 0.55 && t.t > 0.72 && t.b > t.t,
  );
  const indices = band.filter((t) => /^INDEX$/i.test(t.s));
  const sheets = band.filter((t) => /^SHEET$/i.test(t.s));
  if (!indices.length || !sheets.length) return null;
  if (indices.length !== 1 || sheets.length !== 1) return "";
  const index = indices[0],
    sheet = sheets[0];
  const center = (t) => (t.l + t.r) / 2;
  const delta = center(sheet) - center(index);
  const height = Math.max(index.b - index.t, sheet.b - sheet.t);
  if (
    delta < 0.02 ||
    delta > 0.18 ||
    Math.abs(index.t - sheet.t) > height * 0.7
  )
    return "";
  const under = (head, t) =>
    t.t >= head.b &&
    t.t - head.b < height * 4 &&
    Math.abs(center(t) - center(head)) < delta * 0.48;
  const codes = band.filter(
    (t) => under(index, t) && /^\d{3}[-–]\d{3}$/.test(t.s),
  );
  if (codes.length !== 1) return "";
  const page = band
    .filter((t) => under(sheet, t) && Math.abs(t.t - codes[0].t) < height)
    .sort((a, b) => a.l - b.l)
    .map((t) => t.s)
    .join("")
    .replace(/\s+/g, "");
  const digits = /^(\d{1,3})of(\d{1,3})$/i.exec(page);
  if (!digits || +digits[1] < 1 || +digits[1] > +digits[2]) return "";
  return codes[0].s.replace("–", "-") + " / " + Number(digits[1]);
}
function suggestPairs(A, B, order = false) {
  const index = (list) => {
    const ids = new Map();
    list.forEach((id, i) => {
      if (id) ids.set(id, ids.has(id) ? null : i + 1);
    });
    return ids;
  };
  const a = index(A),
    b = index(B);
  return A.map((id, i) => {
    if (order) return i < B.length ? i + 1 : null;
    return id && a.get(id) && b.get(id) ? b.get(id) : null;
  });
}
function mappedSheets(A, B, choices) {
  if (A.length !== choices.length) throw Error("Incomplete sheet map");
  const used = new Set();
  const rows = choices.map((p, i) => {
    if (p !== null) {
      if (!Number.isInteger(p) || p < 1 || p > B.length || used.has(p))
        throw Error("Duplicate or invalid revised sheet");
      used.add(p);
    }
    return { pageA: i + 1, pageB: p, idA: A[i], idB: p ? B[p - 1] : "" };
  });
  B.forEach((id, i) => {
    if (!used.has(i + 1))
      rows.push({ pageA: null, pageB: i + 1, idA: "", idB: id });
  });
  return rows;
}
function switchPair(choices, index, pageB) {
  const next = choices.slice();
  const used = pageB ? next.indexOf(pageB) : -1;
  if (used >= 0) next[used] = next[index];
  next[index] = pageB;
  return next;
}
function issueGroups(results) {
  const list = [];
  for (const item of results) {
    const groups = new Map();
    item.changes.forEach((box, i) => {
      const ref = String(box.ref || "")
        .trim()
        .toUpperCase();
      if (!ref || box.decision === "Noise") return;
      if (!groups.has(ref))
        groups.set(ref, {
          item,
          ref,
          regions: [],
          decisions: new Set(),
          notes: new Set(),
        });
      const group = groups.get(ref);
      group.regions.push(i + 1);
      group.decisions.add(box.decision || "Unreviewed");
      if (box.note?.trim()) group.notes.add(box.note.trim());
    });
    list.push(
      ...Array.from(groups.values()).sort((a, b) =>
        a.ref.localeCompare(b.ref, "en", { numeric: true }),
      ),
    );
  }
  return list;
}

function evidenceWindow(boxes, pageWidth) {
  const x0 = Math.min(...boxes.map((b) => b.x)),
    y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)),
    y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const width = Math.max(
    0.14 * pageWidth,
    (x1 - x0) * 1.4,
    ((y1 - y0) * 1.4 * 5) / 3,
  );
  return {
    x: (x0 + x1 - width) / 2,
    y: (y0 + y1 - (width * 3) / 5) / 2,
    width,
  };
}
const REVIEW_TYPES = [
  "Added",
  "Removed",
  "Moved",
  "Resized",
  "Substitution",
  "Tag",
  "Dimension",
  "Text",
  "Revision",
  "Alignment",
  "Other",
];
function validatedEntries(data, key, count) {
  if (data?.format !== "redline-review/1" || data.key !== key)
    throw Error(
      "Checkpoint mismatch. Use the same two PDFs, settings and sheet pairs.",
    );
  if (!Array.isArray(data.entries) || data.entries.length !== count)
    throw Error("Wrong region count in checkpoint.");
  return data.entries.map((e) => {
    if (
      !e ||
      typeof e.ref !== "string" ||
      e.ref.length > 32 ||
      typeof e.note !== "string" ||
      e.note.length > 600 ||
      !["Confirmed", "Needs check", "Unreviewed", "Noise"].includes(e.decision)
    )
      throw Error("Invalid review record. No changes were applied.");
    const reviewType = e.reviewType === undefined ? "" : e.reviewType;
    if (reviewType !== "" && !REVIEW_TYPES.includes(reviewType))
      throw Error("Invalid change type. No changes were applied.");
    const impact = e.impact === undefined ? "Pending" : e.impact;
    const estimateLine = e.estimateLine === undefined ? "" : e.estimateLine;
    if (
      ![
        "Pending",
        "Priced",
        "No cost impact",
        "Awaiting clarification",
      ].includes(impact) ||
      typeof estimateLine !== "string" ||
      estimateLine.length > 120
    )
      throw Error("Invalid estimate record. No changes were applied.");
    return {
      ref: e.ref,
      note: e.note,
      decision: e.decision,
      reviewType,
      impact,
      estimateLine,
    };
  });
}
if (typeof module !== "undefined")
  module.exports = {
    changesFromMask,
    compareInk,
    longLineMask,
    flagDrift,
    parsePages,
    csvEscape,
    drawingId,
    indexedSheetId,
    suggestPairs,
    mappedSheets,
    switchPair,
    issueGroups,
    evidenceWindow,
    validatedEntries,
  };
