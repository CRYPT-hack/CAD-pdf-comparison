// Compare only aligned, co-located PDF runs. A nearby identical label in another
// bay must never cancel a substitution here. Keep all coordinates in A pixels.
function alignedText(runs, m) {
  return runs.map((t) => {
    const xs = [],
      ys = [];
    for (const x of [t.x, t.x + t.w])
      for (const y of [t.y, t.y + t.h]) {
        xs.push(m.a * x + m.c * y + m.e);
        ys.push(m.b * x + m.d * y + m.f);
      }
    const x = Math.min(...xs),
      y = Math.min(...ys);
    return {
      text: t.text,
      x,
      y,
      w: Math.max(...xs) - x,
      h: Math.max(...ys) - y,
    };
  });
}
function overlap(a, b) {
  return (
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  );
}
function pairLabels(before, after) {
  const bins = new Map(),
    pairs = [],
    owners = new Map();
  function index(t) {
    return [Math.floor((t.x + t.w / 2) / 64), Math.floor((t.y + t.h / 2) / 64)];
  }
  for (const t of after) {
    if (!(t.w > 0 && t.h > 0)) continue;
    const key = index(t).join();
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(t);
  }
  for (const old of before) {
    if (!(old.w > 0 && old.h > 0)) continue;
    const [x, y] = index(old);
    const candidates = [];
    for (let i = x - 1; i <= x + 1; i++)
      for (let j = y - 1; j <= y + 1; j++) {
        for (const next of bins.get([i, j].join()) || []) {
          if (Math.min(old.h, next.h) < 0.65 * Math.max(old.h, next.h))
            continue;
          // A dimension label can shift along its baseline when the span changes.
          const dimension =
            /^\d{2,8}$/.test(old.text) &&
            /^\d{2,8}$/.test(next.text) &&
            Math.abs(old.y - next.y) < 0.15 * old.h &&
            Math.abs(old.w - next.w) < 0.25 * old.w;
          if (
            overlap(old, next) <
            (dimension ? 0.35 : 0.55) * Math.max(old.w * old.h, next.w * next.h)
          )
            continue;
          candidates.push(next);
          owners.set(next, (owners.get(next) || 0) + 1);
        }
      }
    if (candidates.length === 1 && candidates[0].text !== old.text)
      pairs.push({ old, next: candidates[0] });
  }
  return pairs.filter(({ next }) => owners.get(next) === 1);
}
// Compare the printed value independently of geometric registration. A
// unitless number might be a part ID or count. Never infer units from pixels.
function dimensionField(text) {
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/[′’]/g, "'")
    .replace(/[″”]/g, '"')
    .replace(
      /[¼½¾⅛⅜⅝⅞]/g,
      (ch) =>
        " " +
        {
          "¼": "1/4",
          "½": "1/2",
          "¾": "3/4",
          "⅛": "1/8",
          "⅜": "3/8",
          "⅝": "5/8",
          "⅞": "7/8",
        }[ch],
    )
    .trim();
  const m =
    /^(?:(\d{1,7})\s*'\s*-?\s*)?(?:(\d{1,8}(?:\.\d{1,7})?|\.\d{1,7})|(?:(\d{1,7})[ -]+)?(\d{1,4})\/(\d{1,4}))\s*(mm|cm|m|in|ft|'|")\s*(?:(min|max)\.?)?$/.exec(
      normalized,
    );
  if (!m) return null;
  const [, feet, num, whole, top, bottom, unit, qualifier] = m;
  if (top && (!(+bottom > +top) || !+top)) return null;
  const amount = num ? +num : +(whole || 0) + top / bottom;
  if (feet && (!['"', "in"].includes(unit) || amount >= 12)) return null;
  const mm =
    +(feet || 0) * 304.8 +
    amount *
      { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8, "'": 304.8, '"': 25.4 }[
        unit
      ];
  return { mm, qualifier };
}
function measurementKind(left, right) {
  if (!left || !right) return "";
  const roundoff = 8 * Number.EPSILON * Math.max(1, left.mm, right.mm);
  if (Math.abs(left.mm - right.mm) > roundoff) return "Dimension changed";
  return left.qualifier !== right.qualifier
    ? "Dimension qualifier"
    : "Dimension notation";
}

// Some CAD fonts export the numerator, denominator and inch symbol as
// three different runs. An appended limit may even be an unmapped glyph.
// Require a stable stacked fraction on both sides and a visible extension.
function rangeChanges(boxes, before, after) {
  const range = /^["″]\s*[-–]\s*(\S{1,10})\s*["″]$/;
  function stacked(q, runs) {
    const digits = runs.filter(
      (t) =>
        /^\d{1,2}$/.test(t.text) &&
        t.h >= 0.45 * q.h &&
        t.h <= q.h &&
        t.x < q.x &&
        t.x >= q.x - 2 * q.h &&
        Math.abs(t.y - q.y) < q.h,
    );
    if (digits.length !== 2) return "";
    const [n, d] = digits.sort((a, b) => a.x - b.x);
    if (
      +d.text <= +n.text ||
      !+n.text ||
      d.y - n.y < q.h * 0.3 ||
      Math.abs(n.x + n.w - d.x) > 0.4 * q.h ||
      Math.abs(d.x + d.w - q.x) > 0.4 * q.h
    )
      return "";
    return n.text + "/" + d.text + "″";
  }
  for (const [from, to, added] of [
    [before, after, true],
    [after, before, false],
  ]) {
    for (const q of to) {
      const match = range.exec(q.text);
      if (!match || q.h <= 0 || q.w < 2 * q.h) continue;
      const prev = from.filter(
        (t) =>
          /^["″]$/.test(t.text) &&
          Math.abs(t.x - q.x) < 0.22 * q.h &&
          Math.abs(t.y - q.y) < 0.25 * q.h &&
          Math.abs(t.h - q.h) < 0.2 * q.h,
      );
      if (prev.length !== 1) continue;
      const value = stacked(prev[0], from);
      if (!value || value !== stacked(q, to)) continue;
      const extension = { ...q, x: q.x + prev[0].w, w: q.w - prev[0].w };
      const candidates = boxes.filter(
        (b) =>
          !b.drift &&
          b.suggestion === (added ? "Added ink" : "Removed ink") &&
          b.w * b.h < 5 * q.w * q.h &&
          overlap(b, extension) > 0.35 * extension.w * q.h,
      );
      if (candidates.length !== 1) continue;
      const box = candidates[0],
        endpoint = match[1] + '"';
      box.suggestion = "Dimension range";
      box.evidence =
        value +
        " · " +
        (added ? "range added" : "range removed") +
        " · " +
        (dimensionField(endpoint)
          ? "other limit " + endpoint
          : "verify unreadable limit in crop");
    }
  }
}
// A value is tied to a component only if the same local reference survives
// at both positions. A second resistor with the old value may be unchanged.
function componentValue(text) {
  return /^(\d+(?:\.\d+)?[kKmMuUnNpP]?(?:Ω|[FfHhRr])?)\/([RCL]\d{4})$/i.exec(
    text,
  );
}
function componentRef(pair, before, after) {
  const a = componentValue(pair.old.text),
    b = componentValue(pair.next.text);
  if (!a || !b || a[2] !== b[2] || a[1] === b[1]) return "";
  const refs = (t, runs) =>
    runs.filter(
      (r) =>
        /^[RCL]\d{1,5}$/i.test(r.text) &&
        r.text[0] === a[2][0] &&
        Math.abs(r.x - t.x) < t.h &&
        r.y + r.h <= t.y + 0.1 * t.h &&
        t.y - r.y < 3 * t.h,
    );
  const old = refs(pair.old, before),
    next = refs(pair.next, after);
  return old.length === 1 &&
    next.length === 1 &&
    old[0].text === next[0].text &&
    overlap(old[0], next[0]) > 0.5 * old[0].w * old[0].h
    ? old[0].text
    : "";
}
function partField(pair) {
  const part =
    /^[A-Z0-9.-]*\d[A-Z0-9.-]*\((?:SOT|TSSOP|SOIC|QFN|BGA)[-\d]+\)$/i;
  return part.test(pair.old.text) && part.test(pair.next.text);
}
function labelKind(pair, before, after) {
  const { old: a, next: b } = pair;
  const rev = (t, runs) =>
    /^(REV(?:ISION)?[ .:-]+)[A-Z0-9.-]+$/i.test(t.text) ||
    (/^[A-Z0-9.-]{1,5}$/.test(t.text) &&
      runs.some(
        (r) =>
          /^REV(?:ISION)?[.:]?$/i.test(r.text) &&
          Math.abs(r.x + r.w / 2 - t.x - t.w / 2) < Math.max(t.w, r.w) &&
          r.y + r.h <= t.y + t.h * 0.25 &&
          t.y - r.y < 3 * t.h,
      ));
  if (rev(a, before) && rev(b, after)) return "Revision changed";
  if (partField(pair)) return "Part number changed";
  const left = dimensionField(a.text),
    right = dimensionField(b.text);
  const measurement = measurementKind(left, right);
  if (measurement) return measurement;
  const number =
    /^[Ø⌀R]?\s*[+-]?\d+(?:[.,]\d+)?(?:\s*(?:MM|CM|M|°|%|IN|FT|′|″))?$/i;
  if (number.test(a.text) && number.test(b.text)) return "Value changed";
  const tag = /^(?=.*[A-Z])(?=.*\d)[A-Z0-9._/-]{2,32}$/i;
  return tag.test(a.text) && tag.test(b.text) ? "Tag changed" : "Text changed";
}
// A field may have several separated glyph changes. Only combine evidence
// from the same spatially paired field, never from identical text elsewhere.
function stampKind(text) {
  if (
    /^(?:Date:\s*)?\d{4}-\d{2}-\d{2}$/i.test(text) ||
    /^(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), )?(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}$/i.test(
      text,
    )
  )
    return "Date";
  if (/^FY\s*\d{4}[-–]\d{2,4}$/i.test(text)) return "Issue year";
  if (/^\d{1,2}:\d{2}:\d{2}(?:\s*[AP]M)?$/i.test(text)) return "Time";
  if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(text)) return "Date";
  return "";
}
function stampField(pair, w, h, before, after) {
  const kind = stampKind(pair.old.text);
  if (!kind || kind !== stampKind(pair.next.text)) return "";
  const edge = (t) => t.x + t.w < w * 0.055 && t.h > t.w * 2;
  const footer = (t, runs) =>
    t.y > h * 0.9 ||
    (kind === "Date" &&
      t.y > h * 0.75 &&
      t.x > w * 0.6 &&
      runs.some(
        (r) =>
          /^Date:?$/i.test(r.text) &&
          Math.abs(t.y - r.y) < t.h * 0.4 &&
          r.x + r.w <= t.x &&
          t.x - r.x - r.w < 2 * t.h,
      ));
  if (edge(pair.old) && edge(pair.next) && kind !== "Issue year")
    return "Plot " + kind.toLowerCase();
  if (footer(pair.old, before) && footer(pair.next, after))
    return kind === "Date" ? "Footer date" : kind;
  return "";
}
function groupField(boxes, matched, area, hits, part) {
  if (matched.length < 2) return;
  const pad = Math.max(4, Math.min(area.w, area.h) * (part ? 1 : 0.5));
  if (
    matched.some(
      (b) =>
        b.drift ||
        hits.get(b).length ||
        b.x < area.x - pad ||
        b.y < area.y - pad ||
        b.x + b.w > area.x + area.w + pad ||
        b.y + b.h > area.y + area.h + pad,
    )
  )
    return;
  const head = matched[0];
  for (const b of matched.slice(1)) {
    const right = Math.max(head.x + head.w, b.x + b.w),
      bottom = Math.max(head.y + head.h, b.y + b.h);
    head.x = Math.min(head.x, b.x);
    head.y = Math.min(head.y, b.y);
    head.w = right - head.x;
    head.h = bottom - head.y;
    head.pixels += b.pixels;
    boxes.splice(boxes.indexOf(b), 1);
    hits.delete(b);
  }
  matched.length = 1;
}
// Identify complete parenthesized captions on one or two consecutive lines.
// The previous heading may have moved up to make space for the new text.
function noteChanges(boxes, before, after) {
  const key = (s) => s.replace(/\s+/g, " ").toLowerCase();
  if (!before.length || !after.length) return;
  const present = new Set(before.map((r) => key(r.text)));
  const retained = new Set(after.map((r) => key(r.text)));
  const parts = after.filter(
    (r) => r.text.endsWith(")") && !r.text.startsWith("("),
  );
  const found = new Map();
  for (const t of after) {
    if (!t.text.startsWith("(") || present.has(key(t.text)) || t.w < t.h * 4)
      continue;
    let note = t.text,
      tail = null;
    if (!note.endsWith(")")) {
      const next = parts.filter(
        (r) =>
          r.y > t.y + 0.8 * t.h &&
          r.y < t.y + 1.9 * t.h &&
          Math.abs(t.x + t.w / 2 - r.x - r.w / 2) < t.h * 1.5,
      );
      if (next.length !== 1) continue;
      tail = next[0];
      note += " " + tail.text;
    }
    if (
      note.length < 24 ||
      note.length > 120 ||
      note.split(" ").length < 4 ||
      present.has(key(note))
    )
      continue;
    // A rewrapped or replaced note should not be reported as an insertion.
    if (
      before.some(
        (r) =>
          r.text.startsWith("(") &&
          Math.abs(t.y - r.y) < 2 * t.h &&
          Math.abs(t.x - r.x) < t.w * 0.5 &&
          !retained.has(key(r.text)),
      )
    )
      continue;
    const covers = (box, r) => overlap(box, r) > 0.6 * r.w * r.h;
    const candidates = boxes.filter(
      (b) =>
        !b.drift &&
        covers(b, t) &&
        (!tail || covers(b, tail)) &&
        ["Mixed ink", "Added ink", "Text changed", "Uncertain"].includes(
          b.suggestion,
        ),
    );
    if (candidates.length !== 1) continue;
    const box = candidates[0];
    if (box.suggestion === "Text changed") {
      const old = box.evidence.split(" → ")[0];
      if (!after.some((r) => r.text === old && overlap(r, box) > 0)) continue;
    }
    found.set(box, found.has(box) ? null : note);
  }
  for (const [box, note] of found)
    if (note) {
      box.suggestion = "Note added";
      box.evidence = note + " · Check the surrounding detail for other edits.";
    }
}

// Match the rest of the callout literally. A PDF font may extract a
// fractional diameter as an unrelated glyph. Never decode it by guesswork.
function diameterEvidence(labels) {
  if (!labels.length || labels.length > 3) return "";
  const pattern = /^(\d+\s*[~×x]\s*)(\S{1,10})\s*["″]\s*[Ø⌀](.{0,45})$/i;
  const known = /^(?:\d+(?:\.\d+)?|\d+\/\d+|[¼½¾⅛⅜⅝⅞])$/;
  const rows = [];
  for (const { old, next } of labels) {
    const left = pattern.exec(old.text),
      right = pattern.exec(next.text);
    if (
      !left ||
      !right ||
      left[1] !== right[1] ||
      left[3] !== right[3] ||
      left[2] === right[2] ||
      !known.test(right[2])
    )
      return "";
    const from = known.test(left[2])
      ? left[2] + "″"
      : "verify old glyph in crop";
    rows.push(from + " → " + right[2] + "″" + right[3]);
  }
  return rows.join(" · ");
}
// A second pass catches small glyph edits inside the geometric tolerance.
// Require actual visible differing ink on an aligned, unambiguous text pair.
function classifyRegions({
  boxes,
  before,
  after,
  a,
  b,
  comparison,
  w,
  h,
  roi,
}) {
  const shortRun = (r) => r.text.length <= 80;
  const pairs = pairLabels(before.filter(shortRun), after.filter(shortRun));
  const hits = new Map(boxes.map((box) => [box, []]));
  for (const pair of pairs) {
    const { old: t, next: u } = pair;
    const x = Math.max(0, Math.floor(Math.min(t.x, u.x))),
      y = Math.max(0, Math.floor(Math.min(t.y, u.y))),
      endX = Math.min(w, Math.ceil(Math.max(t.x + t.w, u.x + u.w))),
      endY = Math.min(h, Math.ceil(Math.max(t.y + t.h, u.y + u.h)));
    const area = { x, y, w: endX - x, h: endY - y };
    if (area.w <= 0 || area.h <= 0) continue;
    if (
      roi &&
      (x < roi.x * w ||
        y < roi.y * h ||
        endX > (roi.x + roi.w) * w ||
        endY > (roi.y + roi.h) * h)
    )
      continue;
    const matched = boxes.filter((box) => overlap(box, area) > 0);
    if (matched.length) {
      if (stampField(pair, w, h, before, after) || partField(pair))
        groupField(boxes, matched, area, hits, partField(pair));
      for (const box of matched) hits.get(box).push(pair);
      continue;
    }
    if (t.text.length > 32 || u.text.length > 32 || area.w * area.h > 100000)
      continue;
    let lost = 0,
      gained = 0,
      union = 0;
    for (let row = y; row < endY; row++)
      for (let col = x; col < endX; col++) {
        const i = row * w + col;
        if (a[i] || b[i]) union++;
        if (a[i] && !b[i]) lost++;
        if (!a[i] && b[i]) gained++;
      }
    // A single changed digit can be a small fraction of a whole value.
    // Keep the stronger screen for free-form text and require ink in both.
    const compact = [
      "Tag changed",
      "Value changed",
      "Dimension changed",
      "Dimension qualifier",
      "Dimension notation",
    ].includes(labelKind(pair, before, after));
    if (
      lost + gained < Math.max(4, union * (compact ? 0.04 : 0.08)) ||
      union === lost ||
      union === gained
    )
      continue;
    if (boxes.length >= 3000)
      throw Error(
        "Too many differences. Check alignment or compare a smaller window.",
      );
    const box = {
      ...area,
      pixels: lost + gained,
      drift: false,
      textPass: true,
    };
    // Paint the same directional evidence in Overlay as in the fine text check.
    for (let row = y; row < endY; row++)
      for (let col = x; col < endX; col++) {
        const i = row * w + col;
        if (a[i] && !b[i]) comparison.oldOnly[i] = 1;
        if (!a[i] && b[i]) comparison.newOnly[i] = 1;
      }
    boxes.push(box);
    hits.set(box, [pair]);
  }
  const isTag = (t) =>
    !stampKind(t.text) &&
    /^(?=.*[A-Z])(?=.*\d)[A-Z0-9._/-]{2,24}$/i.test(t.text);
  const shortLabel = (t) => /^[a-z]{1,3}$/i.test(t.text);
  const symbolsA = before.filter(shortLabel),
    symbolsB = after.filter(shortLabel);
  const tagsA = before.filter(isTag),
    tagsB = after.filter(isTag);
  for (const box of boxes) {
    let added = 0,
      removed = 0;
    for (let row = box.y; row < box.y + box.h; row++)
      for (let col = box.x; col < box.x + box.w; col++) {
        const i = row * w + col;
        added += comparison.newOnly[i];
        removed += comparison.oldOnly[i];
      }
    const labels = hits.get(box);
    const ink = removed + " removed · " + added + " added pixels";
    const diameters = diameterEvidence(labels);
    if (box.drift) {
      box.suggestion = "Check alignment";
      box.evidence =
        "Long or widespread differences. Verify common reference points.";
    } else if (
      diameters &&
      labels.every((pair) => overlap(pair.next, box) > 0.04 * box.w * box.h)
    ) {
      box.suggestion = "Diameter callout changed";
      box.evidence = diameters;
    } else if (
      labels.length === 1 &&
      (box.textPass ||
        overlap(labels[0].old, box) > 0.05 * box.w * box.h ||
        ([
          "Revision changed",
          "Dimension qualifier",
          "Dimension changed",
          "Dimension notation",
        ].includes(labelKind(labels[0], before, after)) &&
          overlap(labels[0].next, box) > 0.1 * box.w * box.h))
    ) {
      const pair = labels[0];
      box.suggestion =
        stampField(pair, w, h, before, after) || labelKind(pair, before, after);
      box.evidence = pair.old.text + " → " + pair.next.text;
      if (box.suggestion === "Dimension notation")
        box.evidence += " · equal nominal length, check precision";
      const ref = componentRef(pair, before, after);
      if (ref) {
        box.suggestion = "Component value changed";
        box.evidence = ref + " · " + box.evidence;
      }
      if (box.suggestion === "Tag changed") {
        const nearby = before.filter(
          (r) =>
            /^\d+[.-]\d+$/.test(r.text) &&
            r.x >= box.x + box.w &&
            r.x - box.x - box.w < box.w * 0.7 &&
            Math.abs(r.y + r.h / 2 - box.y - box.h / 2) < box.h * 0.35 &&
            after.some(
              (q) => q.text === r.text && overlap(r, q) > 0.65 * r.w * r.h,
            ),
        );
        if (nearby.length === 1) box.evidence += " · near " + nearby[0].text;
      }
      if (box.textPass) box.evidence += " · fine text check";
    } else if (labels.length > 1 || added + removed < 5) {
      box.suggestion = "Uncertain";
      box.evidence =
        labels.length > 1
          ? "Several labels changed here. Check the crops."
          : "Very small mark · " + ink;
    } else {
      box.suggestion =
        added && removed ? "Mixed ink" : added ? "Added ink" : "Removed ink";
      box.evidence = ink;
      // Require corroborating local tag evidence before attributing fragments
      // of erased background linework to a predominantly new or removed mark.
      const inside = (t) => overlap(t, box) > 0.4 * t.w * t.h;
      if (
        !roi &&
        added >= 6 &&
        removed >= 6 &&
        Math.min(added, removed) > 0.5 * Math.max(added, removed)
      ) {
        const left = symbolsA.filter(inside),
          right = symbolsB.filter(inside);
        if (left.length === 1 && right.length === 1) {
          const u = left[0],
            v = right[0],
            shift = Math.hypot(u.x - v.x, u.y - v.y);
          if (
            u.text === v.text &&
            shift > 0.3 * u.h &&
            shift < 1.5 * u.h &&
            Math.abs(u.h - v.h) < 0.12 * u.h &&
            Math.abs(u.w - v.w) < 0.12 * u.w &&
            box.w * box.h <= 5 * u.w * u.h
          ) {
            box.suggestion = "Label shifted";
            box.evidence =
              u.text +
              " · same text at a different position. Check the geometry separately.";
            continue;
          }
        }
      }
      const old = tagsA.filter(inside),
        next = tagsB.filter(inside);
      if (
        !roi &&
        old.length === 1 &&
        next.length === 1 &&
        old[0].text === next[0].text &&
        !overlap(old[0], next[0]) &&
        added > 24 &&
        removed > 24 &&
        Math.min(added, removed) > 0.4 * Math.max(added, removed)
      ) {
        box.suggestion = "Possible move";
        box.evidence =
          old[0].text + " appears at a different position. Verify both crops.";
      } else if (!roi && old.length + next.length === 1) {
        const addition = next.length === 1;
        const tag = (addition ? next : old)[0];
        const opposite = addition ? tagsA : tagsB;
        const dominant = addition ? added : removed,
          residual = addition ? removed : added;
        if (
          dominant >= 12 &&
          residual < dominant * 0.03 &&
          !opposite.some((t) => overlap(t, tag) > 0)
        ) {
          box.suggestion = addition ? "Tag added" : "Tag removed";
          box.evidence = tag.text + " · " + ink;
        }
      }
    }
  }
  // Don't infer a destination from a partial view or from repeated symbols.
  if (!roi) {
    rangeChanges(boxes, before, after);
    suggestReferences(boxes, before, after);
    noteChanges(boxes, before, after);
    suggestMoves(boxes, comparison, w);
  }
  return boxes;
}
// A reflowed paragraph can form one large mixed region. Require a stable
// citation in an overlapping line as an anchor before surfacing a new one.
function suggestReferences(boxes, before, after) {
  function references(runs) {
    const refs = new Map();
    for (const line of runs) {
      for (const m of line.text.matchAll(
        /\b(ASTM|AASHTO|ISO)\s+([A-Z]?)\s*(\d{2,6}(?:[-.]\d+)?)\b/gi,
      )) {
        const key = (m[1] + " " + m[2] + m[3]).toUpperCase();
        if (!refs.has(key)) refs.set(key, []);
        refs.get(key).push(line);
      }
    }
    return refs;
  }
  const a = references(before),
    b = references(after);
  const hints = new Map();
  for (const [src, other, action] of [
    [b, a, "Added"],
    [a, b, "Removed"],
  ]) {
    for (const [key, lines] of src) {
      if (other.has(key) || lines.length !== 1) continue;
      const line = lines[0];
      const anchored = [...references(lines).keys()].some(
        (ref) =>
          src.get(ref).length === 1 &&
          other.get(ref)?.length === 1 &&
          overlap(line, other.get(ref)[0]) > 0.6 * line.w * line.h,
      );
      if (!anchored) continue;
      const candidates = boxes.filter(
        (box) =>
          box.suggestion === "Mixed ink" &&
          overlap(box, line) > 0.5 * line.w * line.h,
      );
      if (candidates.length !== 1) continue;
      const [box] = candidates;
      if (!hints.has(box)) hints.set(box, []);
      hints.get(box).push(action + " " + key);
    }
  }
  for (const [box, changes] of hints) {
    box.suggestion = "Specification changed";
    box.evidence =
      changes.join(" · ") + " · Check the full note for other edits.";
  }
}
// Only pair exact, translation-equivalent masks with one source and one
// destination. Both flags remain independently reviewable.
function suggestMoves(boxes, comparison, w) {
  const groups = new Map();
  for (const [index, box] of boxes.entries()) {
    if (
      !["Added ink", "Removed ink"].includes(box.suggestion) ||
      Math.min(box.w, box.h) < 10 ||
      box.w * box.h > 65536 ||
      box.pixels < 24
    )
      continue;
    const mask =
      box.suggestion === "Added ink" ? comparison.newOnly : comparison.oldOnly;
    const key = [box.w, box.h, box.pixels].join();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ box, index, mask });
  }
  for (const group of groups.values()) {
    if (group.length !== 2 || group[0].mask === group[1].mask) continue;
    const [a, b] = group;
    let match = true;
    for (let y = 0; y < a.box.h && match; y++)
      for (let x = 0; x < a.box.w; x++) {
        if (
          a.mask[(a.box.y + y) * w + a.box.x + x] !==
          b.mask[(b.box.y + y) * w + b.box.x + x]
        ) {
          match = false;
          break;
        }
      }
    if (!match) continue;
    for (const [side, other] of [
      [a, b],
      [b, a],
    ]) {
      side.box.evidence =
        side.box.suggestion +
        " · identical shape at region " +
        (other.index + 1) +
        ". Verify both locations.";
      side.box.suggestion = "Possible move";
    }
  }
}
if (typeof module !== "undefined")
  module.exports = { classifyRegions, alignedText, pairLabels };
