export type AppState = "landing" | "entering" | "rig" | "goodbye";
export type RenderMode = "pbr" | "cad-redline";
export type Point = [number, number, number];
export type DiffItem = {
  id: string;
  change: string;
  delta: string;
  before: string;
  after: string;
};
export type Hotspot = {
  at: Point;
  tag: string;
  detail: string;
  diffs: DiffItem[];
};
export type Waypoint = { name: string; eye: Point; look: Point; pin: Hotspot };
