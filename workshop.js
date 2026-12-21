// A dimensioned, synthetic workshop. Both preview and comparison use these
// exact PDF bytes. Only three pieces of equipment change between issues.
function workshopSheet(revised) {
  const doc = new window.jspdf.jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
    floatPrecision: 4,
  });
  doc.setFileId(
    revised
      ? "5100000000000000000000000000000B"
      : "5100000000000000000000000000000A",
  );
  doc.setCreationDate("D:20261218000000+00'00'");
  const line = (x, y, X, Y) => doc.line(x, y, X, Y);
  const box = (x, y, w, h) => doc.rect(x, y, w, h);
  const ink = (width = 0.16, gray = 44) =>
    doc.setLineWidth(width).setDrawColor(gray);
  function text(
    s,
    x,
    y,
    size = 5,
    align = "center",
    bold = false,
    gray = 36,
    angle = 0,
  ) {
    doc
      .setTextColor(gray)
      .setFont("helvetica", bold ? "bold" : "normal")
      .setFontSize(size);
    doc.text(s, x, y, { align, angle });
  }
  function fill(x, y, w, h, g = 42) {
    doc.setFillColor(g).rect(x, y, w, h, "F");
  }
  function tick(x, y) {
    line(x - 1, y + 1, x + 1, y - 1);
  }
  function dim(points, y, vertical = false) {
    const xy = (v, t) => (vertical ? [t, v] : [v, t]);
    ink(0.12, 73);
    line(...xy(points[0] - 1.5, y), ...xy(points.at(-1) + 1.5, y));
    points.forEach((p, i) => {
      line(...xy(p, y - 1.7), ...xy(p, y + 2.2));
      tick(...xy(p, y));
      if (i)
        text(
          String((p - points[i - 1]) * 100),
          ...xy((points[i - 1] + p) / 2, y - 1),
          5.3,
          "center",
          false,
          38,
          vertical ? 90 : 0,
        );
    });
  }
  function axis(x, y, label) {
    ink(0.22);
    doc.setFillColor(255).circle(x, y, 2.9, "FD");
    text(label, x, y + 0.8, 6.6, "center", true);
  }
  function chair(x, y, flip = 1) {
    ink(0.19);
    doc.roundedRect(x - 2.5, y - 2, 5, 4, 1, 1);
    line(x - 1.9, y + flip * 1.2, x + 1.9, y + flip * 1.2);
  }
  function rack(x, y, w, h, count) {
    ink(0.21);
    box(x, y, w, h);
    ink(0.1, 85);
    for (let i = 0; i < count; i++) {
      const u = x + (i * w) / count,
        v = u + w / count;
      line(u, y, v, y + h);
      line(v, y, u, y + h);
      line(v, y, v, y + h);
    }
  }
  function label(name, id, x, y) {
    text(name, x, y, 6.4, "center", true);
    ink(0.17);
    box(x - 4, y + 1.5, 8, 3.6);
    text(id, x, y + 4.2, 5.5);
  }
  function door(x, y, r, sign = 1) {
    // Hinge on a horizontal wall, swing into the room.
    fill(x, y - 1.2, r, 2.4, 255);
    ink(0.3);
    line(x, y, x, y + sign * r);
    ink(0.12);
    doc.lines(
      [[0, sign * r * 0.5523, -r * 0.4477, sign * r, -r, sign * r]],
      x + r,
      y,
    );
  }
  function glazing(x, y, w) {
    fill(x, y - 1.3, w, 2.6, 255);
    ink(0.19);
    box(x, y - 0.72, w, 1.44);
    line(x, y, x + w, y);
    for (let i = 1; i < 4; i++)
      line(x + (w * i) / 4, y - 0.72, x + (w * i) / 4, y + 0.72);
  }
  ink(0.4);
  box(5, 5, 287, 200);
  line(248, 5, 248, 205);
  ink(0.15);
  box(6.5, 6.5, 240, 197);
  const xs = [35, 85, 135, 185, 235],
    ys = [35, 78, 121, 164];
  ink(0.12, 149);
  doc.setLineDashPattern([4, 1, 0.5, 1], 0);
  for (const x of xs) line(x, 11, x, 172);
  for (const y of ys) line(10, y, 241, y);
  doc.setLineDashPattern([], 0);
  xs.forEach((x, i) => axis(x, 12, "ABCDE"[i]));
  ys.forEach((y, i) => axis(12, y, String(i + 1)));
  dim([35, 235], 19);
  dim(xs, 25);
  dim([35, 43, 75, 85, 114, 153, 185, 206, 235], 31);
  dim([35, 164], 19, true);
  dim(ys, 25, true);
  dim([35, 56, 78, 98, 121, 136, 164], 31, true);
  dim([35, 85, 114, 153, 185, 235], 170);
  dim(xs, 176);
  dim([35, 235], 182);
  dim([35, 78, 99, 121, 164], 241, true);
  // Cut walls, structural grid, glazing and openings.
  fill(34, 34, 202, 2);
  fill(34, 163, 202, 2);
  fill(34, 35, 2, 129);
  fill(234, 35, 2, 129);
  fill(84.3, 35, 1.4, 129);
  fill(35, 77.3, 50, 1.4);
  fill(35, 120.3, 50, 1.4);
  fill(35, 97.5, 50, 1);
  fill(60, 78, 1, 20);
  fill(60, 98, 1, 23);
  fill(185, 35, 1.3, 43);
  fill(185, 77.3, 50, 1.4);
  fill(185, 121, 1.3, 43);
  fill(185, 120.3, 50, 1.4);
  for (const x of [43, 96, 146, 197]) {
    glazing(x, 35, 24);
    glazing(x, 164, 24);
  }
  for (const [x, y, r, s] of [
    [72, 78, 10, -1],
    [43, 78, 9, 1],
    [64, 98, 9, -1],
    [72, 121, 10, 1],
    [44, 121, 9, -1],
    [191, 78, 10, -1],
    [191, 121, 10, 1],
    [122, 164, 13, -1],
  ])
    door(x, y, r, s);
  for (const [x, y] of [
    [85, 81],
    [85, 106],
    [235, 87],
  ]) {
    fill(x - 1.1, y, 2.2, 11, 255);
    ink(0.3);
    line(x, y, x - 11, y);
    ink(0.12);
    doc.lines([[-6.075, 0, -11, -4.925, -11, -11]], x, y + 11);
  }
  for (const x of xs)
    for (const y of ys) {
      fill(x - 1.6, y - 1.6, 3.2, 3.2);
      fill(x - 1, y - 1, 2, 2, 205);
    }
  for (const y of [40, 48, 65]) rack(39, y, 40, 5, 5);
  label("MATERIAL STORE", "102", 59, 58);
  label("ASSEMBLY HALL", "101", 135, 91);
  label("OFFICE", "103", 59, 148);
  label("TOOL ROOM", "104", 210, 58);
  label("MEETING", "105", 211, 132);
  text("WC", 49, 94, 6);
  text("WC", 49, 117, 6);
  text("LOBBY", 72, 104, 5);
  for (const y of [80, 101]) {
    ink(0.2);
    box(37, y, 4, 6);
    doc.ellipse(43, y + 3, 3.2, 2.1);
    box(53, y, 5, 4);
    doc.ellipse(55.5, y + 2, 1.6, 1.3);
  }
  for (const y of [40, 47, 65]) rack(191, y, 37, 5, 4);
  for (const x of [108, 141, 165]) {
    ink(0.23);
    box(x - 9, 39, 18, 6);
    box(x - 8, 40, 6, 4);
    box(x - 1, 40, 9, 4);
  }
  // Equipment clearances are common to both issues.
  for (const x of [94, 125, 156])
    for (const y of [57, 111]) {
      ink(0.14, 120);
      doc.setLineDashPattern([1, 0.75], 0);
      box(x - 2, y - 3, 27, 22);
      doc.setLineDashPattern([], 0);
      if (revised && x === 125 && y === 57) continue;
      ink(0.34);
      box(x, y, 23, 15);
      ink(0.18);
      box(x + 1, y + 1, 21, 13);
      line(x + 1, y + 7.5, x + 22, y + 7.5);
      for (const dx of [2, 19])
        for (const dy of [2, 11]) box(x + dx, y + dy, 2, 2);
      text(
        "BENCH " +
          String(1 + (x - 94) / 31 + (y === 111 ? 3 : 0)).padStart(2, "0"),
        x + 11.5,
        y + 5.5,
        4.6,
      );
    }
  for (const x of [100, 153]) rack(x, 151, 22, 6, 3);
  ink(0.15, 121);
  doc.setLineDashPattern([2, 1], 0);
  box(91, 81, 86, 19);
  doc.setLineDashPattern([], 0);
  if (revised) {
    ink(0.45);
    doc.circle(208, 97, 7);
    line(199, 97, 217, 97);
    line(208, 88, 208, 106);
  }
  ink(0.3);
  box(43, 130, revised ? 32 : 19, 8);
  line(43, 132, revised ? 75 : 62, 132);
  chair(52, 141);
  for (const x of [197, 206, 215, 224]) {
    chair(x, 139, -1);
    chair(x, 154);
  }
  doc.roundedRect(193, 142, 35, 9, 2, 2);
  chair(190, 146);
  chair(231, 146);
  rack(39, 154, 18, 5, 3);
  rack(68, 154, 13, 5, 2);
  // Drawing name, bar scale, north arrow and issue block.
  ink(0.32);
  doc.circle(17, 194, 5);
  text("01", 17, 195, 8, "center", true);
  text("GROUND FLOOR PLAN", 25, 194, 10, "left", true);
  line(25, 195.4, 91, 195.4);
  text("SCALE   1 : 100   /   A4", 25, 199, 5.6, "left");
  for (let i = 0; i < 5; i++) {
    if (i % 2 === 0) fill(145 + i * 10, 194, 10, 2);
    else box(145 + i * 10, 194, 10, 2);
    text(String(i), 145 + i * 10, 192, 5.5);
  }
  text("5 m", 195, 192, 5.5);
  text("N", 230, 188, 6.5, "center", true);
  doc.circle(230, 195, 5);
  doc.setFillColor(32).triangle(230, 189, 227, 199, 230, 197, "F");
  line(230, 189, 233, 199);
  line(233, 199, 230, 197);
  for (const y of [26, 49, 85, 110, 142, 160, 178, 191]) line(248, y, 292, y);
  text("READLINE", 251, 15, 13, "left", true);
  text("R E V I E W     /     S T U D I O", 251, 21, 5.8, "left");
  const small = (s, y) => text(s, 251, y, 5, "left", false, 80);
  small("PROJECT", 31);
  text("WORKSHOP", 251, 38, 10, "left", true);
  text("& ASSEMBLY", 251, 43, 10, "left", true);
  small("GENERAL NOTES", 55);
  [
    "01    ALL DIMENSIONS IN mm.",
    "02    DO NOT SCALE DRAWING.",
    "03    VERIFY OPENINGS ON SITE.",
    "04    READ WITH STRUCTURAL",
    "        AND SERVICES PLANS.",
  ].forEach((s, i) => small(s, 61 + i * 4.5));
  small("LEGEND", 91);
  fill(251, 95, 5, 1.3);
  fill(252, 100, 2.7, 2.7);
  ink(0.18);
  box(251, 106, 5, 2);
  for (const [i, s] of ["CUT WALL", "COLUMN", "WORKBENCH"].entries())
    text(s, 260, 97 + i * 5.3, 5.1, "left");
  small("ISSUE REGISTER", 115);
  ink(0.13);
  for (let i = 0; i < 4; i++) line(248, 118 + i * 6, 292, 118 + i * 6);
  small("REV     DESCRIPTION", 122);
  small("A         INITIAL LAYOUT", 128);
  small("B         EQUIPMENT UPDATE", 134);
  small("DRAWING TITLE", 147);
  text("GROUND FLOOR", 251, 152.5, 8.4, "left", true);
  text("EQUIPMENT PLAN", 251, 157, 8.4, "left", true);
  small("STATUS", 166);
  text("SAMPLE ONLY", 251, 173, 9, "left", true);
  small("SCALE           SIZE          JOB NO.", 183);
  small("1 : 100            A4              024", 188);
  text("A-101", 251, 201, 20, "left", true);
  return new File(
    [doc.output("arraybuffer")],
    "Workshop-" + (revised ? "B" : "A") + ".pdf",
    { type: "application/pdf" },
  );
}
