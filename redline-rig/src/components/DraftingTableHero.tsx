import { memo } from "react";
const row = (n: number, draw: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => draw(i)).join("");
// All coordinates are authored here, never interpolated from user input.
function sheet(rev: boolean) {
  const ink = "#244468",
    diff = rev ? "#d92d20" : ink;
  const path = (d: string, w = 1, c = ink) =>
    `<path d="${d}" stroke="${c}" stroke-width="${w}"/>`;
  const line = (x: number, y: number, a: number, b: number, w = 1, c = ink) =>
    path("M" + x + " " + y + "L" + a + " " + b, w, c);
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    f = "white",
    c = ink,
    s = 1,
  ) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" stroke="${c}" fill="${f}" stroke-width="${s}"/>`;
  const txt = (x: number, y: number, t: string, size = 9, c = ink) =>
    `<text x="${x}" y="${y}" font-family="IBM Plex Mono,monospace" font-size="${size}" stroke="none" fill="${c}">${t}</text>`;
  const rail = (x: number, y: number, n: number) =>
    line(x, y - 11, x + n * 10, y - 11) +
    line(x, y - 6, x + n * 10, y - 6, 0.7) +
    row(n + 1, (i) => line(x + i * 10, y, x + i * 10, y - 11, 0.85));
  const truss = (
    x: number,
    y: number,
    w: number,
    h: number,
    n: number,
    c = ink,
  ) =>
    box(x, y, w, h, "none", c, 1.6) +
    row(n, (i) =>
      path(
        `M${x + (i * w) / n} ${y}v${h}l${w / n} -${h}v${h}l-${w / n} -${h}`,
        1.25,
        c,
      ),
    );
  function boom(x: number, y: number, a: number, n: number, c: string) {
    return (
      box(x - 13, y, 26, 52, "#eef3f8", ink, 2) +
      rail(x - 20, y, 4) +
      box(x - 21, y - 21, 43, 21, "white", ink, 2) +
      box(x - 18, y - 18, 14, 11, "#8194aa") +
      path(`M${x - 16} ${y - 21}l17 -42 15 42m-30 0 14 -34 12 34`, 1.6) +
      `<g transform="translate(${x} ${y - 14}) rotate(${a})">` +
      truss(0, -6, n, 12, Math.round(n / 16), c) +
      path(
        "M0 " +
          (a < -90 ? 48 : -48) +
          "L" +
          n +
          " -6M0 " +
          (a < -90 ? 44 : -44) +
          "L" +
          n * 0.77 +
          " -6",
        1.2,
        c,
      ) +
      `<g transform="translate(${n} 0) rotate(${-a})">` +
      path("M0 0v86h4V0M-2 86h8l-3 7zM2 93q7 9 -4 5", 1.4, c) +
      "</g></g>"
    );
  }
  const cloud = (x: number, y: number, rx: number, ry: number, n: number) => {
    const xy = (i: number) => [
      x + rx * Math.cos((i * 6.283185) / n),
      y + ry * Math.sin((i * 6.283185) / n),
    ];
    return path(
      "M" +
        xy(0).join(" ") +
        row(n, (i) => {
          const [a, b] = xy(i + 0.5);
          return (
            "Q" +
            (x + (a - x) * (1 + 12 / rx)) +
            " " +
            (y + (b - y) * (1 + 12 / ry)) +
            " " +
            xy(i + 1).join(" ")
          );
        }) +
        "Z",
      2.3,
      diff,
    );
  };
  return (
    box(0, 0, 940, 660, "#fff", "#d7dee8") +
    box(19, 19, 902, 622, "none", ink, 1.2) +
    row(
      9,
      (i) =>
        line(69 + i * 100, 19, 69 + i * 100, 28) +
        txt(65 + i * 100, 14, String(i + 1), 8) +
        line(69 + i * 100, 641, 69 + i * 100, 631),
    ) +
    row(
      6,
      (i) =>
        txt(8, 75 + i * 100, "ABCDEF"[i], 9) +
        line(19, 72 + i * 100, 28, 72 + i * 100),
    ) +
    txt(39, 53, "OFFSHORE PLATFORM", 18) +
    txt(39, 71, "NORTH ELEVATION   /   A–01", 10) +
    txt(812, 52, rev ? "REV B" : "REV A", 22, diff) +
    txt(812, 69, "SCALE   1:250", 10) +
    '<g opacity=".44" stroke-dasharray="9 4 2 4">' +
    row(8, (i) => line(125 + i * 97, 101, 125 + i * 97, 575, 0.75)) +
    row(6, (i) => line(55, 145 + 79 * i, 864, 145 + 79 * i, 0.7)) +
    "</g>" +
    row(5, (i) => {
      const y = [100, 286, 381, 439, 536][i];
      return (
        path("M765 " + y + "H886m-34 -4l8 8m-4 -8v8", 0.95) +
        txt(
          800,
          y - 6,
          ["+64.500", "+33.200", "+26.800", "+18.200", "±00.000"][i],
          10,
        )
      );
    }) +
    line(856, 100, 856, 539, 0.75) +
    line(78, 537, 818, 537, 1.7) +
    row(55, (i) =>
      line(
        89 + i * 13,
        542 + (i % 4) * 3,
        99 + i * 13,
        542 + (i % 4) * 3,
        0.55,
      ),
    ) +
    row(4, (i) => {
      let x = 203 + i * 165;
      return (
        (i < 3 ? row(2, (j) => truss(x, 438 + j * 53, 165, 53, 2)) : "") +
        box(x - 10, 424, 21, 118, "#dae4ed", ink, 2.4) +
        box(x - 5, 424, 6, 116) +
        row(6, (k) => box(x - 12, 439 + k * 18, 25, 3, "#ccd7e3"))
      );
    }) +
    row(
      2,
      (i) =>
        truss(155, 381 + i * 42, 598, 16, 24) +
        box(151, 378 + i * 42, 606, 5, "#829ab2") +
        rail(157, 378 + i * 42, 59),
    ) +
    row(
      10,
      (i) =>
        box(167 + i * 63, 397, 7, 23, "#d3dfec") +
        line(170 + i * 63, 397, 229 + i * 63, 420, 2),
    ) +
    row(22, (i) => {
      let x = 180 + i * 26,
        h = 17 + ((i * 7) % 36);
      return (
        box(x, 378 - h, 23, h, "#f1f5fa") +
        row(4, (k) => line(x + k * 5 + 2, 378 - h, x + k * 5 + 2, 378, 0.55)) +
        rail(x, 378 - h, 2)
      );
    }) +
    row(3, (i) => {
      let y = 278 + i * 32;
      return (
        box(189, y, 161, 32, "white", ink, 1.8) +
        rail(188, y, 16) +
        row(
          9,
          (k) =>
            box(195 + 17 * k, y + 9, 12, 9, "#8198ac") +
            line(195 + k * 17, y + 21, 206 + k * 17, y + 21, 0.8),
        ) +
        box(299, y + 4, 17, 28) +
        truss(350, y, 43, 32, 1)
      );
    }) +
    path(
      "M144 232L217 277H268L330 232M180 232L237 277 294 232M220 232V277M260 232V277",
      2.6,
    ) +
    truss(124, 222, 222, 12, 16) +
    rail(124, 221, 22) +
    row(10, (i) => {
      const x = 458 - 5 * i,
        y = 92 + i * 25,
        w = 32 + 10 * i;
      return (
        path("M" + x + " " + y + "h" + w + "l5 25H" + (x - 5) + "z", 2.7) +
        path(
          "M" + x + " " + y + "l" + (w + 5) + " 25m-5 -25l-" + (w + 5) + " 25",
          2,
          i === 5 ? diff : ink,
        ) +
        box(x - 5, y + 22, w + 10, 3, "#9cb0c3")
      );
    }) +
    box(450, 77, 48, 13) +
    rail(450, 77, 5) +
    path(
      "M470 92v238m7 -238v238M405 346L454 90M542 346L495 90M461 75V43m4 32V56",
      2,
    ) +
    truss(392, 329, 168, 20, 10) +
    rail(392, 329, 17) +
    boom(378, 270, -144, 239, ink) +
    boom(614, 273, -36, 210, diff) +
    row(4, (i) => {
      const x = 648 + 24 * i;
      return (
        box(x, 273 - i * 8, 18, 86 + i * 8, "#e0e7f1") +
        row(6, (k) => box(x - 2, 279 - i * 8 + 11 * k, 22, 2)) +
        path("M" + (x + 9) + " " + (273 - i * 8) + "v-16h-23v32", 3)
      );
    }) +
    row(6, (i) =>
      path(
        "M411 " + (376 - i * 4) + "h92v-19h86v-46h33v24h44v42h51",
        2.2,
        i < 4 ? diff : ink,
      ),
    ) +
    truss(558, 339, 183, 34, 7, diff) +
    rail(562, 339, 18) +
    row(5, (i) =>
      path("M185 " + (400 + i * 3) + "h118l16 6h124l9 -6h147", 1.4),
    ) +
    (rev
      ? cloud(634, 342, 106, 51, 23) +
        cloud(475, 228, 65, 38, 15) +
        path("M686 314l78 -61h73M525 222l46 -45h38", 1.6, diff) +
        txt(766, 247, "PR-2", 14, diff) +
        txt(570, 171, "D-07", 13, diff) +
        path("M734 176l-23 -31h-53", 1.5, diff) +
        txt(650, 138, "CR-01", 13, diff)
      : "") +
    row(
      3,
      (i) =>
        path("M" + (203 + i * 165) + " 551v33m-4 -8l8 -8h165l-8 8m4 -25v33") +
        txt(270 + i * 165, 564, "12 000", 11),
    ) +
    line(40, 603, 900, 603) +
    txt(41, 624, "RR–OS–001    /    GENERAL ARRANGEMENT", 11) +
    box(537, 585, 384, 56) +
    line(537, 602, 921, 602) +
    line(727, 585, 727, 641) +
    line(829, 585, 829, 641) +
    txt(546, 597, "DRAWING NUMBER", 9) +
    txt(547, 627, "OS–104–A", 19) +
    txt(737, 597, "SHEET", 9) +
    txt(737, 627, "01 / 05", 16) +
    txt(840, 597, "REVISION", 9) +
    txt(840, 628, rev ? "B" : "A", 23, diff)
  );
}
const original = sheet(false),
  revised = sheet(true);
export default memo(function DraftingTableHero({
  start,
}: {
  start: () => void;
}) {
  return (
    <button
      className="tabletop"
      aria-label="Enter the offshore platform drawing"
      onClick={start}
      onPointerMove={(e) => {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const b = e.currentTarget.getBoundingClientRect();
        const s = e.currentTarget.style;
        s.setProperty(
          "--rx",
          (1 - (2 * (e.clientY - b.top)) / b.height) * 4 + "deg",
        );
        s.setProperty(
          "--ry",
          ((2 * (e.clientX - b.left)) / b.width - 1) * 5 + "deg",
        );
      }}
      onPointerLeave={(e) => e.currentTarget.removeAttribute("style")}
    >
      <span className="pile">
        {[original, revised].map((s, i) => (
          <svg
            className={"sheet s" + i}
            key={i}
            viewBox="0 0 940 660"
            fill="none"
            dangerouslySetInnerHTML={{ __html: s }}
          />
        ))}
        <span className="pencil">
          <i />
          <b />
          <em />
        </span>
      </span>
    </button>
  );
});
