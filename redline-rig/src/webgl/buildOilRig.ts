import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Point } from "../types/app";

export type Part = {
  color: string;
  diff?: string;
  ghost?: boolean;
  wall?: string;
  paint?: "heli" | "hazard";
};
const steel = "#334155",
  deck = "#525d6a",
  yellow = "#e5a91a",
  wall = "#d9dce0",
  white = "#f6f6f1",
  red = "#b94830",
  glass = "#183847";
export function buildOilRig() {
  const rig = new T.Group(),
    bins = new Map<string, T.BufferGeometry[]>();
  function add(
    g: T.BufferGeometry,
    p: Point,
    color: string,
    options: Partial<Part> = {},
  ) {
    const key = JSON.stringify({ color, ...options });
    if (!bins.has(key)) bins.set(key, []);
    g.translate(...p);
    bins.get(key)!.push(g.index ? g.toNonIndexed() : g);
  }
  const block = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c = steel,
    opt?: Partial<Part>,
  ) => add(new T.BoxGeometry(w, h, d), [x, y, z], c, opt);
  const post = (
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    c = steel,
    n = 16,
    opt?: Partial<Part>,
  ) => add(new T.CylinderGeometry(r, r, h, n), [x, y, z], c, opt);
  function beam(a: Point, b: Point, r: number, c = steel, opt?: Partial<Part>) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b),
      dir = end.clone().sub(start);
    const g = new T.CylinderGeometry(r, r, dir.length(), r < 0.08 ? 6 : 12, 1);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        dir.normalize(),
      ),
    );
    add(g, start.lerp(end, 0.5).toArray(), c, opt);
  }
  function rail(x: number, y: number, z: number, w: number, d = 0) {
    for (const h of [0.54, 1.08])
      beam([x, y + h, z], [x + w, y + h, z + d], 0.052, yellow);
    const n = Math.ceil(Math.hypot(w, d) / 2);
    for (let i = 0; i <= n; i++)
      post(x + (w * i) / n, y + 0.54, z + (d * i) / n, 0.045, 1.08, yellow, 6);
  }
  // Jacket piles, landing collars and X-braced bays
  for (const x of [-18, 0, 18])
    for (const z of [-9, 9]) {
      post(x, 7, z, 1.38, 22, steel);
      post(x, 2, z, 1.42, 3.5, yellow);
      post(x, 0.2, z, 1.43, 0.7, red);
      for (const h of [4, 12, 15.6]) post(x, h, z, 1.57, 0.46, deck);
      for (const [dx, dz] of [
        [18, 0],
        [0, 18],
      ])
        if (x + dx <= 18 && z + dz <= 9) {
          for (const h of [1, 8, 14])
            beam([x, h, z], [x + dx, h, z + dz], 0.37);
          for (const h of [1, 8])
            for (const k of [0, 1])
              beam([x, h + k * 7, z], [x + dx, h + 7 - k * 7, z + dz], 0.32);
        }
    }
  for (const y of [14.2, 18.2]) {
    block(0, y - 0.34, 0, 44, 0.68, 26, deck);
    for (const z of [-13, 13]) {
      rail(-22, y, z, 44);
      block(0, y - 0.46, z, 44, 0.21, 0.12, yellow);
    }
    for (const x of [-22, 22]) rail(x, y, -13, 0, 26);
  }
  for (let x = -21; x <= 21; x += 3.5)
    for (const z of [-12, 12]) {
      block(x, 16, z, 0.32, 3.6, 0.34);
      if (x < 21) beam([x, 14.3, z], [x + 3.5, 17.7, z], 0.16);
    }
  for (let j = 0; j < 5; j++)
    beam(
      [-20, 15 + j * 0.48, 11],
      [20, 15 + j * 0.48, 11],
      0.17,
      [wall, red, steel, yellow, wall][j],
    );
  // Quarters, control room, curtain panels and access balconies
  for (let level = 0; level < 3; level++) {
    const y = 18.2 + 3.8 * level;
    block(-12, y + 1.88, 5, 15.8, 3.7, 11.5, level === 2 ? white : wall);
    block(-12, y + 1.88, 10.9, 15.8, 3.68, 0.2, wall, {
      wall: level === 2 ? "CONTROL C-01" : level ? "WALL-05A" : "WALL-04A",
      diff: level === 0 ? "W-04" : undefined,
    });
    if (!level)
      block(-12, y + 1.88, 10.66, 15.8, 3.68, 0.2, wall, {
        diff: "W-04",
        ghost: true,
      });
    for (const x of [-19.84, -4.16])
      block(x, y + 1.88, 5, 0.2, 3.68, 11.55, wall, { wall: "WALL-03B" });
    block(-12, y + 3.73, 5, 16.5, 0.2, 12.6, steel);
    for (let i = 0; i < 9; i++) {
      const x = -19 + i * 1.72;
      if (i === 6 && level !== 2) continue;
      block(x, y + 2.06, 11.05, 1.35, 1.3, 0.14, steel);
      block(x, y + 2.06, 11.14, 1.17, 1.1, 0.06, glass);
      block(x, y + 2.06, 11.19, 0.05, 1.1, 0.05, wall);
    }
    for (let i = 0; i < 5; i++)
      for (const x of [-20, -4])
        block(x, y + 2, 1 + i * 2, 0.18, 1.1, 1.26, glass);
    if (level < 2) {
      block(
        -8.68,
        y + 1.28,
        11.09,
        level ? 0.9 : 1.2,
        2.54,
        0.18,
        red,
        level ? {} : { diff: "D-04" },
      );
      if (!level)
        block(-8.83, y + 1.28, 11.09, 0.9, 2.54, 0.18, red, {
          diff: "D-04",
          ghost: true,
        });
      block(-8.68, y + 1.8, 11.21, 0.52, 0.54, 0.08, glass);
      block(-8.29, y + 1.2, 11.23, 0.19, 0.07, 0.07, white);
    }
    if (level) {
      rail(-20, y, 12.1, 16);
      block(-12, y, 11.66, 16, 0.15, 1.55);
    }
    for (let i = 0; i < 16; i++)
      block(-19.5 + i, y + 3.14, 11.03, 0.05, 0.8, 0.05, deck);
  }
  rail(-20, 29.7, 11, 16);
  for (let i = 0; i < 4; i++) {
    const x = -18 + 3 * i;
    post(x, 31, 9, 0.08, 4 + i, white);
    post(x, 33 + i * 0.5, 9, 0.13, 0.23, red);
  }
  for (let l = 0; l < 3; l++) {
    const y = 18.2 + l * 3.8;
    for (let i = 0; i < 17; i++)
      block(-2.7, y + i * 0.223, 10 - i * 0.41, 1.7, 0.125, 0.43, deck);
    for (const x of [-3.55, -1.85]) {
      beam([x, y, 10], [x, y + 3.8, 3], 0.12);
      beam([x, y + 1, 10], [x, y + 4.8, 3], 0.063, yellow);
      for (let i = 0; i < 5; i++)
        post(x, y + 0.5 + i * 0.95, 10 - i * 1.75, 0.05, 1, yellow);
    }
    block(-2.7, y + 3.77, 2, 2, 0.15, 2.3);
    block(-2.7, y, 10.6, 2, 0.15, 1.5);
  }
  // Octagonal flight deck and perimeter lights
  post(-16, 31.6, -6, 11, 0.8, steel, 8);
  add(
    new T.CircleGeometry(10.8, 8).rotateX(-Math.PI / 2),
    [-16, 32.02, -6],
    white,
    { paint: "heli" },
  );
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8,
      x = -16 + 10.2 * Math.sin(a),
      z = -6 + 10.2 * Math.cos(a);
    beam([-16, 25, -6], [x, 31.3, z], 0.19, deck);
    post(x, 32.13, z, 0.1, 0.26, yellow);
  }
  for (const x of [-19, -13])
    for (const z of [-10, -3]) post(x, 25, z, 0.36, 13.6);
  // Pipe gallery, bolted flanges and processing vessels
  for (let i = 0; i < 5; i++) {
    const y = 19.5 + i * 0.64,
      z = i === 4 ? 10.3 : 9.7;
    const color = [steel, white, red, steel, yellow][i];
    beam([3, y, z], [20, y, z], 0.22, color, i === 4 ? { diff: "PR-2" } : {});
    if (i === 4)
      beam([3, y, 9.7], [20, y, 9.7], 0.22, color, {
        diff: "PR-2",
        ghost: true,
      });
    beam([3, y, z], [3, y, 6], 0.22, color);
    for (const x of [5, 10, 16, 19])
      beam([x - 0.09, y, z], [x + 0.09, y, z], 0.32, deck);
  }
  for (const x of [4, 8, 12, 16, 20]) {
    block(x, 20.6, 9, 0.3, 4.8, 0.3, steel);
    block(x, 23, 9.7, 0.38, 0.24, 2.25);
    block(
      x,
      20.6,
      10.8,
      0.22,
      4.8,
      0.22,
      steel,
      x === 12 ? { diff: "PS-6" } : {},
    );
  }
  block(11, 23.25, 9.7, 19, 0.28, 2.4, white, { paint: "hazard" });
  rail(1.5, 23.4, 10.8, 19);
  for (let i = 0; i < 4; i++) {
    const x = 10 + i * 3.3,
      h = 8 + (i % 3) * 3;
    post(x, 18.2 + h / 2, 3, 1.34, h, wall, 24);
    for (let j = 0; j < 4; j++)
      post(x, 19 + (j * (h - 1)) / 4, 3, 1.39, 0.2, deck);
    post(x, 18.2 + h, 3, 1.35, 0.7, yellow);
    post(x, 19.4 + h, 3, 0.31, 2.4, steel);
    beam([x, 20.6 + h, 3], [x, 20.6 + h, -1], 0.29);
    post(x, 19 + h / 2, -1, 0.29, h + 3);
  }
  block(14, 21, -6, 11, 5.6, 5, wall, { wall: "DECK-02" });
  rail(8.5, 23.8, -3.5, 11);
  // Tapered derrick, crown hoist, guide rails
  const corner = (j: number, i: number): Point => [
    4 + [1, -1, -1, 1][i % 4] * (5 - 0.39 * j),
    18.2 + j * 4.55,
    -2 + [1, 1, -1, -1][i % 4] * (5 - 0.39 * j),
  ];
  for (let j = 0; j < 10; j++)
    for (let i = 0; i < 4; i++) {
      const a = corner(j, i),
        b = corner(j, i + 1),
        c = corner(j + 1, i),
        d = corner(j + 1, i + 1);
      const paint = j >= 7 ? (j % 2 ? red : white) : deck;
      beam(a, c, 0.255, paint);
      beam(a, b, 0.175, paint);
      if (j === 4 && i === 0) {
        beam(b, c, 0.24, red, { diff: "D-07" });
        beam(a, d, 0.24, paint, { diff: "D-07", ghost: true });
      } else {
        beam(a, d, 0.112, paint);
        beam(b, c, 0.112, paint);
      }
    }
  for (const j of [3, 6, 10]) {
    let w = 12 - 0.78 * j,
      y = 18.2 + j * 4.55;
    for (const side of [-1, 1]) {
      block(4, y, -2 + (side * w) / 2, w, 0.2, 1.2);
      rail(4 - w / 2, y, -2 + (side * w) / 2, w);
    }
  }
  post(4, 40, -2, 0.38, 44, yellow);
  for (let i = 0; i < 6; i++) post(3.25 + i * 0.3, 46, -2.7, 0.045, 35);
  block(4, 64.1, -2, 3.6, 0.8, 3.6, red);
  block(4, 34, -2, 1.5, 3, 1.6, yellow);
  // Revolving lattice crane and narrow flare walkway
  function boom(p: Point, v: Point, count: number, r: number, flare = false) {
    const point = (i: number, k: number): Point => [
      p[0] + v[0] * i,
      p[1] + v[1] * i + (k === 2 ? r : 0),
      p[2] + v[2] * i + (k === 0 ? -r / 2 : k === 1 ? r / 2 : 0),
    ];
    for (let i = 0; i < count; i++)
      for (let k = 0; k < 3; k++) {
        const c = flare ? deck : yellow,
          opt = !flare && i === count - 1 ? { diff: "CR-01" } : {};
        beam(point(i, k), point(i + 1, k), 0.11, c, opt);
        beam(point(i, k), point(i, (k + 1) % 3), 0.074, c, opt);
        beam(point(i, k), point(i + 1, (k + 1) % 3), 0.076, c, opt);
      }
  }
  post(17, 25, -8, 1.34, 14, yellow);
  block(17, 32, -8, 6, 2.8, 3, yellow);
  block(18, 32.5, -6.45, 2.7, 1.36, 0.2, glass);
  boom([17, 33, -8], [1.6, 1.2, 0], 10, 1.65);
  beam([31.4, 43.8, -8.8], [31.4, 43.8, -7.2], 0.16, steel, {
    diff: "CR-01",
    ghost: true,
  });
  for (const z of [-8.8, -7.2]) {
    beam([15, 33, z], [16, 39, z], 0.14, yellow);
    beam([16, 39, z], [19, 33, z], 0.14, yellow);
    beam([16, 39, z], [33, 46.65, z], 0.05);
    beam([33, 45, z], [33, 30, -8], 0.05);
  }
  block(33, 29.5, -8, 0.8, 1.3, 0.8, white, { paint: "hazard" });
  boom([-17, 20, -11], [-2, 0.85, -0.3], 11, 1.1, true);
  post(-39, 31, -14.3, 0.34, 4, red);
  for (const [key, parts] of bins) {
    const geometry = mergeGeometries(parts);
    const mesh = new T.Mesh(geometry);
    mesh.userData = JSON.parse(key);
    rig.add(mesh);
    for (const g of parts) g.dispose();
  }
  return rig;
}
