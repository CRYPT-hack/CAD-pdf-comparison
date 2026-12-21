// Small, offline digit reader for a tightly selected horizontal callout.
// Build local glyph prototypes in memory. No PDF strings, network or font downloads.
const dimensionReader = (() => {
  let bank;
  function components(image, cut) {
    const { width: w, height: h, data } = image,
      mask = new Uint8Array(w * h),
      list = [];
    for (let i = 0; i < mask.length; i++) {
      const k = i * 4;
      mask[i] =
        data[k + 3] > 150 &&
        data[k] * 3 + data[k + 1] * 4 + data[k + 2] < cut * 8;
    }
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      const queue = [i];
      mask[i] = 0;
      let l = w,
        t = h,
        r = 0,
        b = 0;
      for (let k = 0; k < queue.length; k++) {
        const j = queue[k],
          x = j % w,
          y = Math.floor(j / w);
        l = Math.min(l, x);
        t = Math.min(t, y);
        r = Math.max(r, x);
        b = Math.max(b, y);
        for (let v = Math.max(y - 1, 0); v <= Math.min(y + 1, h - 1); v++)
          for (let u = Math.max(x - 1, 0); u <= Math.min(x + 1, w - 1); u++) {
            const n = v * w + u;
            if (mask[n]) {
              queue.push(n);
              mask[n] = 0;
            }
          }
      }
      if (queue.length >= 2)
        list.push({ l, t, r, b, w: r - l + 1, h: b - t + 1, queue, stride: w });
      if (list.length > 40) return [];
    }
    return list.sort((a, b) => a.l - b.l);
  }
  function signature(c) {
    const out = new Float32Array(12 * 18);
    for (const i of c.queue) {
      const x = (((i % c.stride) - c.l) * 12) / c.w,
        y = ((Math.floor(i / c.stride) - c.t) * 18) / c.h;
      for (let v = Math.floor(y); v < Math.min(18, y + 18 / c.h); v++)
        for (let u = Math.floor(x); u < Math.min(12, x + 12 / c.w); u++)
          out[v * 12 + u] +=
            (Math.min(u + 1, x + 12 / c.w) - Math.max(u, x)) *
            (Math.min(v + 1, y + 18 / c.h) - Math.max(v, y));
    }
    return { out, ratio: c.w / c.h };
  }
  function templates() {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }),
      result = [];
    for (const family of [
      "Arial",
      "sans-serif",
      "monospace",
      "serif",
      "DejaVu Sans",
    ])
      for (const style of ["", "italic ", "bold "])
        for (const size of [17, 27, 44]) {
          ctx.font = style + size + "px " + family;
          for (let d = 0; d <= 9; d++) {
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, 64, 64);
            ctx.fillStyle = "black";
            ctx.fillText(String(d), 8, 50);
            const c = components(ctx.getImageData(0, 0, 64, 64), 160);
            if (c.length === 1) result.push({ ...signature(c[0]), d });
          }
        }
    // Narrow drafting numerals have a different stem and foot from the
    // browser defaults. Model both a straight stem and a diagonal seven.
    for (const d of [1, 7])
      for (const tilt of [0, 0.18, 0.28])
        for (const pen of [3, 4.5, 6])
          for (const foot of [0, 4, 7]) {
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, 64, 64);
            ctx.lineWidth = pen;
            ctx.lineJoin = "round";
            ctx.beginPath();
            if (d === 1) {
              ctx.moveTo(24 + tilt * 40, 14);
              ctx.lineTo(32 + tilt * 40, 12);
              ctx.lineTo(32, 52);
              ctx.moveTo(32 - foot, 51);
              ctx.lineTo(32 + foot, 51);
            } else {
              ctx.moveTo(17 + tilt * 40, 12);
              ctx.lineTo(42 + tilt * 40, 12);
              ctx.lineTo(24, 52);
            }
            ctx.stroke();
            const c = components(ctx.getImageData(0, 0, 64, 64), 160);
            if (c.length === 1) result.push({ ...signature(c[0]), d });
          }
    return result;
  }
  // A slash between digits can look like an italic 1. Veto a bare
  // diagonal with straight row centers before comparing glyph templates.
  function slash(c) {
    if (c.w < 0.26 * c.h) return false;
    const sums = new Float64Array(c.h),
      counts = new Uint32Array(c.h);
    for (const i of c.queue) {
      const y = Math.floor(i / c.stride) - c.t;
      sums[y] += i % c.stride;
      counts[y]++;
    }
    let xy = 0,
      yy = 0,
      mean = 0;
    const center = (c.h - 1) / 2;
    for (let y = 0; y < c.h; y++) {
      sums[y] /= counts[y];
      xy += (y - center) * sums[y];
      yy += (y - center) ** 2;
      mean += sums[y] / c.h;
    }
    const slope = xy / yy;
    return (
      Math.abs(slope) > 0.24 &&
      sums.every(
        (x, y) =>
          Math.abs(x - mean - slope * (y - center)) <
          Math.max(0.68, c.h * 0.045),
      )
    );
  }
  function identify(c) {
    bank ??= templates();
    const { out, ratio } = signature(c),
      scores = Array(10).fill(Infinity);
    for (const s of bank) {
      let total = 0;
      for (let j = 0; j < out.length; j++) total += (out[j] - s.out[j]) ** 2;
      const cost = total / out.length + 0.1 * (s.ratio - ratio) ** 2;
      scores[s.d] = Math.min(scores[s.d], cost);
    }
    const d = scores.indexOf(Math.min(...scores));
    scores.sort((a, b) => a - b);
    return { d, cost: scores[0], gap: scores[1] - scores[0] };
  }
  // Fraction separators are geometry, not glyphs. Check a single
  // forward slash or a horizontal rule separating two aligned rows.
  function fraction(list, bar, H) {
    let quotes = 0;
    const pieces = list.filter((c) => c !== bar);
    const rule = bar.w > bar.h * 2.5;
    const midX = (c) => (c.l + c.r) / 2,
      midY = (c) => (c.t + c.b) / 2;
    const top = [],
      bottom = [],
      whole = [];
    const row = (c) => c.h >= 0.67 * H;
    const digits = pieces.filter((c) => {
      if (
        c.h < 0.48 * H &&
        c.l > midX(bar) &&
        midY(c) < midY(bar) &&
        c.w < 0.35 * H
      ) {
        quotes++;
        return false;
      }
      return true;
    });
    if (!digits.length || ![0, 2].includes(quotes)) return;
    const inline =
      !rule &&
      digits.every((c) => row(c) && Math.abs(midY(c) - midY(bar)) < 0.24 * H);
    if (inline) {
      const left = digits.filter((c) => midX(c) < midX(bar));
      bottom.push(...digits.filter((c) => midX(c) > midX(bar)));
      const splits = left
        .map((c, i) => (i ? c.l - left[i - 1].r - 1 : 0))
        .map((gap, i) => (gap > 0.24 * H ? i : 0))
        .filter(Boolean);
      if (splits.length > 1) return;
      whole.push(...left.slice(0, splits[0] || 0));
      top.push(...left.slice(splits[0] || 0));
    } else {
      for (const c of digits) {
        if (c.r < bar.l && Math.abs(midY(c) - midY(bar)) < 0.2 * H && row(c))
          whole.push(c);
        else if (midY(c) < midY(bar) - 0.12 * H) top.push(c);
        else if (midY(c) > midY(bar) + 0.12 * H) bottom.push(c);
        else return;
      }
    }
    if (
      !top.length ||
      !bottom.length ||
      top.length > 3 ||
      bottom.length > 3 ||
      whole.length > 5
    )
      return;
    const center = (cs) => (cs[0].l + cs.at(-1).r) / 2;
    if (rule) {
      if (
        Math.max(
          Math.abs(center(top) - midX(bar)),
          Math.abs(center(bottom) - midX(bar)),
        ) >
          0.35 * bar.w ||
        top.some((c) => c.b >= bar.t) ||
        bottom.some((c) => c.t <= bar.b)
      )
        return;
    } else if (
      center(top) >= midX(bar) ||
      center(bottom) <= midX(bar) ||
      top.at(-1).r < bar.l - H * 0.42 ||
      bottom[0].l > bar.r + H * 0.42
    )
      return;
    const ref = top[0].h;
    if (
      ref < 9 ||
      [...top, ...bottom].some((c) => Math.abs(c.h - ref) > 0.26 * ref)
    )
      return;
    if (whole.length && top[0].l - whole.at(-1).r > H * 0.8) return;
    let worst = 0,
      gap = 1;
    function parse(cs) {
      let text = "";
      for (const [i, c] of cs.entries()) {
        if (
          c.h < 9 ||
          c.w / c.h < 0.17 ||
          c.w > c.h * 1.09 ||
          slash(c) ||
          Math.abs(midY(c) - midY(cs[0])) > 0.25 * c.h ||
          (i && c.l - cs[i - 1].r - 1 > c.h * 0.32)
        )
          return "";
        const hit = identify(c);
        worst = Math.max(worst, hit.cost);
        gap = Math.min(gap, hit.gap);
        text += hit.d;
      }
      return text;
    }
    const num = parse(top),
      den = parse(bottom),
      lead = parse(whole);
    if (
      !num ||
      !den ||
      (whole.length && !lead) ||
      num.startsWith("0") ||
      den.startsWith("0") ||
      +num >= +den
    )
      return;
    return {
      text: (lead ? lead + " " : "") + num + "/" + den,
      quotes,
      worst,
      gap,
    };
  }
  // Exact decimal and rational comparison, without rounding to a displayed value.
  function equal(a, b) {
    function ratio(s) {
      const m = /^(?:(\d+) )?(\d+)\/(\d+)$/.exec(s);
      if (m)
        return [BigInt(m[1] || 0) * BigInt(m[3]) + BigInt(m[2]), BigInt(m[3])];
      const parts = s.split(".");
      return [BigInt(parts.join("")), 10n ** BigInt(parts[1]?.length || 0)];
    }
    const [x, y] = ratio(a),
      [z, t] = ratio(b);
    return x * t === y * z;
  }
  function attempt(image, threshold) {
    const list = components(image, threshold);
    if (!list.length || list.length > 15) return;
    const H = Math.max(...list.map((c) => c.h)),
      large = list.filter((c) => c.h > 0.68 * H);
    if (H < 10 || !large.length) return;
    if (
      list.some(
        (c) =>
          c.l === 0 ||
          c.t === 0 ||
          c.r === image.width - 1 ||
          c.b === image.height - 1,
      )
    )
      return;
    const bars = list.filter(
      (c) =>
        (c.h >= H * 0.65 && slash(c)) || (c.w >= 0.65 * H && c.w > c.h * 2.5),
    );
    if (bars.length) {
      if (bars.length !== 1) return;
      const bar = bars[0];
      if (bar.h >= H * 0.65) {
        const avg = (upper) => {
          const pts = bar.queue.filter(
            (i) => Math.floor(i / bar.stride) <= (bar.t + bar.b) / 2 === upper,
          );
          return pts.reduce((n, i) => n + (i % bar.stride), 0) / pts.length;
        };
        if (avg(true) <= avg(false)) return;
      }
      return fraction(list, bar, H);
    }
    const bottom = Math.max(...large.map((c) => c.b));
    let text = "",
      quotes = 0,
      worst = 0,
      gap = 1,
      last = null;
    for (const c of list) {
      if (last && c.l - last.r - 1 > 0.68 * H) return;
      last = c;
      if (c.h < 0.42 * H && c.w < 0.48 * H) {
        if (
          c.b >= bottom - 0.15 * H &&
          !quotes &&
          c.w < 0.31 * H &&
          c.h < 0.32 * H
        ) {
          text += ".";
          continue;
        }
        if (c.b < bottom - 0.49 * H && c.h >= 0.1 * H && text) {
          quotes++;
          continue;
        }
        return;
      }
      if (
        quotes ||
        c.h < 0.68 * H ||
        Math.abs(c.b - bottom) > 0.22 * H ||
        c.w > c.h * 1.09 ||
        c.w < 0.17 * c.h
      )
        return;
      if (slash(c)) return;
      const hit = identify(c);
      text += hit.d;
      worst = Math.max(worst, hit.cost);
      gap = Math.min(gap, hit.gap);
    }
    if (!/^\d{1,7}(?:\.\d{1,4})?$/.test(text) || quotes > 2) return;
    return { text, quotes, worst, gap };
  }
  function read(image) {
    if (image.width * image.height > 800000) return null;
    const results = [120, 155, 190]
      .map((t) => attempt(image, t))
      .filter(Boolean);
    const good = results.filter((t) => t.worst < 0.115 && t.gap > 0.004);
    if (good.length < 2 || results.some((t) => t.text !== good[0].text))
      return null;
    return { text: good[0].text, inches: good.every((t) => t.quotes === 2) };
  }
  return { read, equal };
})();
