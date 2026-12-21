// Vectors are in rendered page pixels. Only the search radius uses screen pixels.
const sheetPrecision = (() => {
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  function index(w, h) {
    const grid = new Map(),
      cell = 48,
      key = (x, y) => x + 65536 * y;
    let count = 0,
      entries = 0,
      limited = false;
    function add(a, b) {
      const len = dist(a, b);
      if (!Number.isFinite(len) || len < 1.5) return;
      const [x, y] = a,
        dx = b[0] - x,
        dy = b[1] - y;
      // Clip the search interval, never invent endpoints at the crop boundary.
      let lo = 0,
        hi = 1;
      for (const [p, d, size] of [
        [x, dx, w],
        [y, dy, h],
      ]) {
        if (!d) {
          if (p < 0 || p > size) return;
          continue;
        }
        const u = -p / d,
          v = (size - p) / d;
        lo = Math.max(lo, Math.min(u, v));
        hi = Math.min(hi, Math.max(u, v));
      }
      if (lo > hi) return;
      const n = Math.max(1, Math.ceil(((hi - lo) * len) / (cell / 2)));
      if (entries + n > 1200000 || count >= 180000) {
        limited = true;
        return;
      }
      const s = { a, b, dx, dy, len };
      count++;
      // Sample densely and include neighbouring cells in each query.
      let prev;
      for (let i = 0; i <= n; i++) {
        const t = lo + ((hi - lo) * i) / n;
        const k = key(
          Math.floor((x + t * dx) / cell),
          Math.floor((y + t * dy) / cell),
        );
        if (k === prev) continue;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(s);
        entries++;
        prev = k;
      }
    }
    function nearest(p, r, visible = () => true) {
      if (!Number.isFinite(r) || r <= 0) return null;
      const near = new Set(),
        lines = [];
      const reach = Math.min(5, 1 + Math.ceil(r / cell)),
        cx = Math.floor(p[0] / cell),
        cy = Math.floor(p[1] / cell);
      for (let i = -reach; i <= reach; i++)
        for (let j = -reach; j <= reach; j++) {
          const list = grid.get(key(cx + i, cy + j));
          if (list)
            for (const s of list) {
              near.add(s);
              if (near.size > 12000) return null;
            }
        }
      let best = null;
      function offer(q, kind, penalty = 0) {
        if (q[0] < 0 || q[1] < 0 || q[0] > w || q[1] > h) return;
        const d = dist(p, q),
          score = d + penalty * r;
        if (d <= r && (!best || score < best.score) && visible(q))
          best = { point: q, kind, score };
      }
      for (const s of near) {
        const { a, b, dx, dy, len } = s;
        const t = Math.max(
          0,
          Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (len * len)),
        );
        const d = dist(p, [a[0] + t * dx, a[1] + t * dy]);
        if (d > r) continue;
        lines.push({ s, d });
        offer(a, "Endpoint");
        offer(b, "Endpoint");
        if (len > 2 * r)
          offer([a[0] + dx / 2, a[1] + dy / 2], "Midpoint", 0.14);
      }
      lines.sort((a, b) => a.d - b.d || b.s.len - a.s.len);
      for (let i = 0; i < Math.min(lines.length, 64); i++)
        for (let j = 0; j < i; j++) {
          const u = lines[i].s,
            v = lines[j].s,
            det = u.dx * v.dy - u.dy * v.dx;
          if (Math.abs(det) < 0.035 * u.len * v.len) continue;
          const x = v.a[0] - u.a[0],
            y = v.a[1] - u.a[1];
          const t = (x * v.dy - y * v.dx) / det,
            k = (x * u.dy - y * u.dx) / det;
          if (t < 0 || t > 1 || k < 0 || k > 1) continue;
          offer(
            [u.a[0] + t * u.dx, u.a[1] + t * u.dy],
            "Intersection",
            Math.min(u.len, v.len) > r ? -0.2 : 0,
          );
        }
      return best;
    }
    return {
      add,
      nearest,
      get count() {
        return count;
      },
      get limited() {
        return limited;
      },
    };
  }
  function geometry(list, viewport, lib, w, h) {
    const grid = index(w, h),
      { OPS: O, Util } = lib,
      stack = [];
    let matrix = viewport.transform;
    const map = (x, y) => [
      matrix[0] * x + matrix[2] * y + matrix[4],
      matrix[1] * x + matrix[3] * y + matrix[5],
    ];
    for (let i = 0; i < list.fnArray.length && !grid.limited; i++) {
      const op = list.fnArray[i],
        args = list.argsArray[i];
      if (op === O.save || op === O.paintFormXObjectBegin) {
        stack.push(matrix);
        if (op === O.paintFormXObjectBegin && args[0])
          matrix = Util.transform(matrix, args[0]);
      } else if (op === O.restore || op === O.paintFormXObjectEnd)
        matrix = stack.pop() || viewport.transform;
      else if (op === O.transform) matrix = Util.transform(matrix, args);
      else if (op === O.constructPath && args[0] !== O.endPath) {
        const data = args[1]?.[0];
        if (!data?.length) continue;
        let a, start;
        for (let j = 0; j < data.length && !grid.limited;) {
          const k = data[j++];
          if (k === 0) start = a = map(data[j++], data[j++]);
          else if (k === 1 || k === 4) {
            const b = k === 4 ? start : map(data[j++], data[j++]);
            if (a && b) grid.add(a, b);
            a = b;
          } else if (k === 2 || k === 3) {
            // Never treat a Bézier's control polygon as drawn geometry.
            j += k === 2 ? 4 : 2;
            a = map(data[j++], data[j++]);
          } else break;
        }
      }
    }
    return grid;
  }
  function runs(items) {
    const result = [];
    let prev = null;
    for (const it of items) {
      if (!it.str || !it.transform) continue;
      const [a, b, , , x, y] = it.transform,
        size = Math.hypot(a, b) || 1;
      const dx = x - (prev?.x || 0),
        dy = y - (prev?.y || 0);
      if (
        prev &&
        Math.abs(dx * b - dy * a) < size * size * 0.45 &&
        Math.hypot(dx, dy) < size * 3 &&
        Math.abs(prev.angle - Math.atan2(b, a)) < 0.01
      )
        result[result.length - 1] += it.str;
      else result.push(it.str);
      prev = it.hasEOL
        ? null
        : {
            x: x + (a * it.width) / size,
            y: y + (b * it.width) / size,
            angle: Math.atan2(b, a),
          };
    }
    return result;
  }
  function printed(lines) {
    const ratios = new Map();
    let blocked = false,
      warning = false;
    for (let s of lines) {
      s = s
        .replace(/[″“”]/g, '"')
        .replace(/(\d)([¼½¾⅛⅜⅝⅞])/g, "$1 $2")
        .normalize("NFKC")
        .replace(/[⁄]/g, "/")
        .replace(/[′’]/g, "'")
        .replace(/[″“”]/g, '"')
        .replace(/''/g, '"')
        .trim();
      if (
        /\b(?:N\.?\s*T\.?\s*S|NOT\s+TO\s+SCALE|AS\s+(?:NOTED|SHOWN|INDICATED)|VARIES|MULTIPLE\s+SCALES)\b/i.test(
          s,
        )
      )
        blocked = true;
      if (/\bDO\s+NOT\s+SCALE\b/i.test(s)) warning = true;
      if (/\b(?:SCALE|ESCALA)\s*[:=]?\s*1\s*[:/]\s*\d+\s*[:/]\s*\d+/i.test(s))
        blocked = true;
      const scale = /\b(?:SCALE|ESCALA|ÉCHELLE|MASSSTAB)\b/i.test(s);
      // Consume imperial labels before looking for ratios. Otherwise
      // SCALE 1/4" = 1'-0" would also be read as a metric 1:4.
      s = s.replace(
        /(?:^|[^\d./-])(?:(\d+)[ -]+(?=\d+\s*\/))?(\d+)(?:\s*\/\s*(\d+))?\s*"\s*=\s*(\d+)\s*'(?:\s*-?\s*(\d+)\s*")?/g,
        (_, whole, num, den, feet, inches) => {
          const paper = Number(whole || 0) + Number(num) / Number(den || 1);
          const n = (Number(feet) * 12 + Number(inches || 0)) / paper;
          if (n > 0 && n <= 100000 && Number(inches || 0) < 12)
            ratios.set(n, { ratio: n, unit: "ft" });
          else blocked = true;
          return " ";
        },
      );
      for (const m of s.matchAll(
        /(?:^|[^\d.])1\s*([:/])\s*(\d{1,5})(?![\d./,:]|\s*")/g,
      )) {
        const n = +m[2];
        if (
          !n ||
          (!scale &&
            (m[1] === "/" || !/^1\s*:\s*\d+\s*(?:@?\s*A[0-5])?$/i.test(s)))
        )
          continue;
        ratios.set(n, { ratio: n, unit: "mm" });
      }
    }
    if (blocked || ratios.size > 1)
      return { message: "Mixed scales or NTS. Calibrate the detail manually." };
    if (!ratios.size)
      return { message: "No clear scale label. Calibrate a known dimension." };
    const value = [...ratios.values()][0];
    if (warning)
      return {
        message:
          "Printed 1:" +
          value.ratio +
          " · Do not scale warning. Check a known dimension.",
      };
    return {
      ...value,
      message:
        "Check page size and a printed dimension before using this scale.",
    };
  }
  function reference(scale, w, pixelsPerPt) {
    const length =
      (w / pixelsPerPt / 72) *
      scale.ratio *
      (scale.unit === "ft" ? 1 / 12 : 25.4);
    if (!Number.isFinite(length) || length < 1e-6 || length > 1e8)
      throw new Error("Scale outside supported range");
    return {
      points: [
        [0, 0],
        [w, 0],
      ],
      length,
      unit: scale.unit,
      printed: scale.ratio,
    };
  }
  return { index, geometry, runs, printed, reference };
})();
if (typeof module !== "undefined") module.exports = sheetPrecision;
